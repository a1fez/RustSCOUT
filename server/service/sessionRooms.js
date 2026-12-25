// Комнаты «Сессии» — общий список игроков для группы друзей.
//
// Доступ: только для пользователей, вошедших через Steam. Вход в комнату — по
// коду приглашения (8 символов, ~10^12 вариантов). Ссылка-приглашение — это тот
// же код в URL (?room=CODE), отдельный пароль не нужен: ссылку и пароль всё
// равно отправляют одним и тем же каналом, так что второй фактор ничего не
// добавляет, кроме неудобства. Защита строится иначе:
//   • вход только с авторизацией Steam (видно, кто именно зашёл);
//   • лимит попыток входа с одного IP (см. роут);
//   • владелец может закрыть вход, сменить код (старая ссылка умирает) и
//     выгнать участника — выгнанный больше не войдёт по этому же коду;
//   • лимит участников в комнате.
//
// Всё хранится в Redis и само исчезает через ROOM_TTL_SEC без активности.
//
// Ключи:
//   room:<id>               JSON мета комнаты
//   roomcode:<code>         -> id
//   room:<id>:members       hash steamId -> JSON участника
//   room:<id>:banned        set steamId
//   room:<id>:players       hash key -> JSON игрока
//   room:<id>:feed          list JSON событий (свежие слева)
//   userroom:<steamId>      -> id (пользователь состоит максимум в одной комнате)

const crypto = require('crypto');
const redisClient = require('../redis.js');
const { resolveServerNames } = require('./serverNames.js');

const ROOM_TTL_SEC = 24 * 60 * 60;   // комната живёт сутки с последней активности
const MAX_MEMBERS = 8;
const MAX_PLAYERS = 20;
const FEED_LEN = 60;
const PRESENCE_MS = 25 * 1000;       // «в комнате сейчас» — был активен за последние 25с
const DIFF_LOCK_SEC = 4;             // пересчёт переходов игроков не чаще раза в 4с на комнату

// Без похожих символов (0/O, 1/I/L), чтобы код легко продиктовать в войсе.
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LEN = 8;

class RoomError extends Error {
  constructor(reason, status = 400) {
    super(reason);
    this.reason = reason;
    this.status = status;
  }
}

const k = {
  meta: (id) => `room:${id}`,
  code: (code) => `roomcode:${code}`,
  members: (id) => `room:${id}:members`,
  banned: (id) => `room:${id}:banned`,
  players: (id) => `room:${id}:players`,
  feed: (id) => `room:${id}:feed`,
  lock: (id) => `room:${id}:difflock`,
  user: (steamId) => `userroom:${steamId}`,
};

function safeParse(raw) {
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function generateCode() {
  let out = '';
  for (let i = 0; i < CODE_LEN; i++) out += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  return out;
}

// Пользователь может ввести код с дефисом, пробелами, в нижнем регистре.
function normalizeCode(input) {
  const code = String(input || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length !== CODE_LEN) return null;
  for (const ch of code) if (!CODE_ALPHABET.includes(ch)) return null;
  return code;
}

function cleanName(input, fallback) {
  const name = String(input || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 40);
  return name || fallback;
}

function memberFromUser(user) {
  return {
    steamId: String(user.steamId),
    name: user.personaname || 'Steam user',
    avatar: user.avatarLink || '',
    joinedAt: Date.now(),
    lastSeen: Date.now(),
  };
}

async function getMeta(id) {
  return safeParse(await redisClient.get(k.meta(id)));
}

// Продлить жизнь всех ключей комнаты.
async function touch(id, code) {
  const multi = redisClient.multi();
  for (const key of [k.meta(id), k.members(id), k.banned(id), k.players(id), k.feed(id)]) {
    multi.expire(key, ROOM_TTL_SEC);
  }
  if (code) multi.expire(k.code(code), ROOM_TTL_SEC);
  await multi.exec();
}

async function pushFeed(id, event) {
  const entry = { id: crypto.randomUUID(), at: Date.now(), ...event };
  await redisClient.multi()
    .lPush(k.feed(id), JSON.stringify(entry))
    .lTrim(k.feed(id), 0, FEED_LEN - 1)
    .expire(k.feed(id), ROOM_TTL_SEC)
    .exec();
}

// Комната, в которой сейчас состоит пользователь (или null). Висящие ссылки чистим.
async function getUserRoomId(steamId) {
  const id = await redisClient.get(k.user(steamId));
  if (!id) return null;
  const isMember = await redisClient.hExists(k.members(id), String(steamId));
  if (!isMember) {
    await redisClient.del(k.user(steamId));
    return null;
  }
  return id;
}

async function requireMembership(user) {
  const id = await getUserRoomId(user.steamId);
  if (!id) throw new RoomError('not_in_room', 404);
  const meta = await getMeta(id);
  if (!meta) {
    await redisClient.del(k.user(user.steamId));
    throw new RoomError('room_not_found', 404);
  }
  return meta;
}

function requireOwner(meta, user) {
  if (meta.ownerSteamId !== String(user.steamId)) throw new RoomError('not_owner', 403);
}

async function addMember(id, user) {
  const member = memberFromUser(user);
  await redisClient.multi()
    .hSet(k.members(id), member.steamId, JSON.stringify(member))
    .set(k.user(member.steamId), id, { EX: ROOM_TTL_SEC })
    .exec();
  return member;
}

async function deleteRoom(meta) {
  const memberIds = await redisClient.hKeys(k.members(meta.id));
  const multi = redisClient.multi()
    .del([k.meta(meta.id), k.members(meta.id), k.banned(meta.id), k.players(meta.id), k.feed(meta.id), k.lock(meta.id)])
    .del(k.code(meta.code));
  for (const sid of memberIds) multi.del(k.user(sid));
  await multi.exec();
}

// Убрать участника. Если ушёл владелец — права переходят к тому, кто в комнате дольше всех.
// Если никого не осталось — комната удаляется.
async function removeMember(meta, steamId) {
  await redisClient.multi().hDel(k.members(meta.id), String(steamId)).del(k.user(String(steamId))).exec();

  const rest = Object.values(await redisClient.hGetAll(k.members(meta.id))).map(safeParse).filter(Boolean);
  if (rest.length === 0) {
    await deleteRoom(meta);
    return { deleted: true };
  }

  if (meta.ownerSteamId === String(steamId)) {
    rest.sort((a, b) => a.joinedAt - b.joinedAt);
    const heir = rest[0];
    meta.ownerSteamId = heir.steamId;
    await redisClient.set(k.meta(meta.id), JSON.stringify(meta), { EX: ROOM_TTL_SEC });
    await pushFeed(meta.id, { type: 'owner', actor: heir.name });
  }
  return { deleted: false };
}

async function leaveCurrent(user) {
  const id = await getUserRoomId(user.steamId);
  if (!id) return;
  const meta = await getMeta(id);
  if (!meta) {
    await redisClient.del(k.user(user.steamId));
    return;
  }
  const { deleted } = await removeMember(meta, user.steamId);
  if (!deleted) await pushFeed(id, { type: 'leave', actor: user.personaname });
}

// ─────────────────────────────────────────────────────────────
// Публичные операции
// ─────────────────────────────────────────────────────────────

async function createRoom(user, name) {
  await leaveCurrent(user);

  const id = crypto.randomUUID();
  let code = null;
  for (let i = 0; i < 5 && !code; i++) {
    const candidate = generateCode();
    const ok = await redisClient.set(k.code(candidate), id, { NX: true, EX: ROOM_TTL_SEC });
    if (ok) code = candidate;
  }
  if (!code) throw new RoomError('internal', 500);

  const meta = {
    id,
    code,
    name: cleanName(name, `${user.personaname || 'Squad'} room`),
    ownerSteamId: String(user.steamId),
    createdAt: Date.now(),
    locked: false,
  };
  await redisClient.set(k.meta(id), JSON.stringify(meta), { EX: ROOM_TTL_SEC });
  await addMember(id, user);
  await pushFeed(id, { type: 'create', actor: user.personaname });
  await touch(id, code);
  return meta;
}

// Только посмотреть, что за комната по коду (для экрана приглашения) — без входа.
async function peekRoom(codeInput) {
  const code = normalizeCode(codeInput);
  if (!code) throw new RoomError('invalid_code');
  const id = await redisClient.get(k.code(code));
  const meta = id && (await getMeta(id));
  if (!meta) throw new RoomError('room_not_found', 404);
  const members = await redisClient.hLen(k.members(id));
  return { name: meta.name, members, maxMembers: MAX_MEMBERS, locked: meta.locked };
}

async function joinRoom(user, codeInput) {
  const code = normalizeCode(codeInput);
  if (!code) throw new RoomError('invalid_code');

  const id = await redisClient.get(k.code(code));
  const meta = id && (await getMeta(id));
  if (!meta) throw new RoomError('room_not_found', 404);

  const steamId = String(user.steamId);
  if (await redisClient.hExists(k.members(id), steamId)) return meta; // уже внутри

  if (await redisClient.sIsMember(k.banned(id), steamId)) throw new RoomError('banned', 403);
  if (meta.locked) throw new RoomError('room_locked', 403);
  if ((await redisClient.hLen(k.members(id))) >= MAX_MEMBERS) throw new RoomError('room_full', 403);

  await leaveCurrent(user);
  await addMember(id, user);
  await pushFeed(id, { type: 'join', actor: user.personaname });
  await touch(id, code);
  return meta;
}

async function leaveRoom(user) {
  await requireMembership(user);
  await leaveCurrent(user);
}

async function setLocked(user, locked) {
  const meta = await requireMembership(user);
  requireOwner(meta, user);
  meta.locked = Boolean(locked);
  await redisClient.set(k.meta(meta.id), JSON.stringify(meta), { EX: ROOM_TTL_SEC });
  await pushFeed(meta.id, { type: meta.locked ? 'lock' : 'unlock', actor: user.personaname });
  return meta;
}

async function rotateCode(user) {
  const meta = await requireMembership(user);
  requireOwner(meta, user);

  let code = null;
  for (let i = 0; i < 5 && !code; i++) {
    const candidate = generateCode();
    const ok = await redisClient.set(k.code(candidate), meta.id, { NX: true, EX: ROOM_TTL_SEC });
    if (ok) code = candidate;
  }
  if (!code) throw new RoomError('internal', 500);

  await redisClient.del(k.code(meta.code));
  meta.code = code;
  await redisClient.set(k.meta(meta.id), JSON.stringify(meta), { EX: ROOM_TTL_SEC });
  await pushFeed(meta.id, { type: 'rotate', actor: user.personaname });
  return meta;
}

async function kickMember(user, targetSteamId) {
  const meta = await requireMembership(user);
  requireOwner(meta, user);
  const target = String(targetSteamId || '');
  if (!target || target === String(user.steamId)) throw new RoomError('invalid_target');

  const raw = await redisClient.hGet(k.members(meta.id), target);
  const member = safeParse(raw);
  if (!member) throw new RoomError('invalid_target', 404);

  await redisClient.multi().sAdd(k.banned(meta.id), target).expire(k.banned(meta.id), ROOM_TTL_SEC).exec();
  await removeMember(meta, target);
  await pushFeed(meta.id, { type: 'kick', actor: user.personaname, target: member.name });
}

// player — результат resolvePlayerOnServer / resolvePlayerByBmId (уже проверенные сервером данные).
async function addPlayer(user, player) {
  const meta = await requireMembership(user);
  const key = player.steamId ? String(player.steamId) : `bm:${player.bmId}`;

  if (await redisClient.hExists(k.players(meta.id), key)) throw new RoomError('already_added', 409);
  if ((await redisClient.hLen(k.players(meta.id))) >= MAX_PLAYERS) throw new RoomError('players_full', 403);

  const name = player.steam?.personaname || player.bmName || `BM ${player.bmId}`;
  const entry = {
    key,
    steamId: player.steamId || null,
    bmId: player.bmId ? String(player.bmId) : null,
    name,
    avatar: player.steam?.avatarfull || '',
    profileUrl: player.steam?.profileurl || null,
    addedBy: { steamId: String(user.steamId), name: user.personaname },
    addedAt: Date.now(),
    lastServerId: player.currentServer?.id ? String(player.currentServer.id) : null,
  };

  await redisClient.hSet(k.players(meta.id), key, JSON.stringify(entry));
  await pushFeed(meta.id, { type: 'add', actor: user.personaname, target: name });
  await touch(meta.id, meta.code);
  return entry;
}

async function removePlayer(user, key) {
  const meta = await requireMembership(user);
  const entry = safeParse(await redisClient.hGet(k.players(meta.id), String(key)));
  if (!entry) throw new RoomError('invalid_target', 404);
  // Убрать игрока может тот, кто его добавил, или владелец комнаты.
  if (entry.addedBy?.steamId !== String(user.steamId) && meta.ownerSteamId !== String(user.steamId)) {
    throw new RoomError('not_owner', 403);
  }
  await redisClient.hDel(k.players(meta.id), String(key));
  await pushFeed(meta.id, { type: 'remove', actor: user.personaname, target: entry.name });
}

// Состояние комнаты для опроса фронтом. Попутно:
//   • отмечает присутствие текущего пользователя;
//   • раз в несколько секунд сравнивает, где сейчас игроки, и пишет переходы в ленту.
async function getState(user) {
  const meta = await requireMembership(user);
  const id = meta.id;
  const me = String(user.steamId);

  // Присутствие
  const meRaw = safeParse(await redisClient.hGet(k.members(id), me));
  if (meRaw) {
    meRaw.lastSeen = Date.now();
    // Имя/аватар могли поменяться в Steam с прошлого входа.
    meRaw.name = user.personaname || meRaw.name;
    meRaw.avatar = user.avatarLink || meRaw.avatar;
    await redisClient.hSet(k.members(id), me, JSON.stringify(meRaw));
  }
  await redisClient.expire(k.user(me), ROOM_TTL_SEC);

  const [membersRaw, playersRaw, feedRaw] = await Promise.all([
    redisClient.hGetAll(k.members(id)),
    redisClient.hGetAll(k.players(id)),
    redisClient.lRange(k.feed(id), 0, FEED_LEN - 1),
  ]);

  const now = Date.now();
  const members = Object.values(membersRaw)
    .map(safeParse)
    .filter(Boolean)
    .sort((a, b) => a.joinedAt - b.joinedAt)
    .map((m) => ({
      steamId: m.steamId,
      name: m.name,
      avatar: m.avatar,
      joinedAt: m.joinedAt,
      isOwner: m.steamId === meta.ownerSteamId,
      present: now - m.lastSeen < PRESENCE_MS,
    }));

  const players = Object.values(playersRaw).map(safeParse).filter(Boolean).sort((a, b) => b.addedAt - a.addedAt);

  // Где игроки сейчас — по тем же данным онлайна, что и обычный поиск.
  const withBm = players.filter((p) => p.bmId);
  const current = withBm.length ? await redisClient.mGet(withBm.map((p) => `player:${p.bmId}:server`)) : [];
  const nowServer = {};
  withBm.forEach((p, i) => { nowServer[p.key] = current[i] || null; });

  const names = await resolveServerNames(
    players.flatMap((p) => [nowServer[p.key], p.lastServerId]).filter(Boolean)
  );
  const nameOf = (sid) => (sid ? names[String(sid)] || null : null);

  // Переходы считает только один запрос в окно DIFF_LOCK_SEC — остальные участники
  // просто читают результат, чтобы события не задваивались.
  const gotLock = players.length > 0
    && (await redisClient.set(k.lock(id), '1', { NX: true, EX: DIFF_LOCK_SEC }));
  if (gotLock) {
    for (const p of withBm) {
      const prev = p.lastServerId || null;
      const next = nowServer[p.key];
      if (prev === next) continue;
      const event = !prev
        ? { type: 'p_online', target: p.name, to: nameOf(next) }
        : !next
        ? { type: 'p_left', target: p.name, from: nameOf(prev) }
        : { type: 'p_switched', target: p.name, from: nameOf(prev), to: nameOf(next) };
      await pushFeed(id, event);
      p.lastServerId = next;
      await redisClient.hSet(k.players(id), p.key, JSON.stringify(p));
    }
  }

  const feed = gotLock
    ? (await redisClient.lRange(k.feed(id), 0, FEED_LEN - 1)).map(safeParse).filter(Boolean)
    : feedRaw.map(safeParse).filter(Boolean);

  return {
    room: {
      id,
      name: meta.name,
      code: meta.code,
      locked: meta.locked,
      createdAt: meta.createdAt,
      isOwner: meta.ownerSteamId === me,
    },
    me,
    members,
    players: players.map((p) => {
      const sid = p.bmId ? nowServer[p.key] : null;
      return {
        key: p.key,
        steamId: p.steamId,
        bmId: p.bmId,
        name: p.name,
        avatar: p.avatar,
        profileUrl: p.profileUrl,
        addedBy: p.addedBy,
        addedAt: p.addedAt,
        isOnline: Boolean(sid),
        serverId: sid,
        serverName: nameOf(sid),
        canRemove: p.addedBy?.steamId === me || meta.ownerSteamId === me,
      };
    }),
    feed,
    limits: { members: MAX_MEMBERS, players: MAX_PLAYERS },
  };
}

// ─────────────────────────────────────────────────────────────
// Админка
// ─────────────────────────────────────────────────────────────

const META_KEY_RE = /^room:[0-9a-f-]{36}$/;

// Все живые комнаты с участниками — для админ-панели.
async function listRooms() {
  const ids = [];
  for await (const keys of redisClient.scanIterator({ MATCH: 'room:*', COUNT: 500 })) {
    for (const key of [].concat(keys)) if (META_KEY_RE.test(key)) ids.push(key.slice(5));
  }

  const now = Date.now();
  const rooms = await Promise.all(ids.map(async (id) => {
    const meta = await getMeta(id);
    if (!meta) return null;
    const [membersRaw, playerCount, feedLen] = await Promise.all([
      redisClient.hGetAll(k.members(id)),
      redisClient.hLen(k.players(id)),
      redisClient.lLen(k.feed(id)),
    ]);
    const members = Object.values(membersRaw).map(safeParse).filter(Boolean)
      .sort((a, b) => a.joinedAt - b.joinedAt)
      .map((m) => ({
        steamId: m.steamId,
        name: m.name,
        avatar: m.avatar,
        isOwner: m.steamId === meta.ownerSteamId,
        present: now - m.lastSeen < PRESENCE_MS,
        lastSeen: m.lastSeen,
      }));
    return {
      id,
      name: meta.name,
      code: meta.code,
      locked: meta.locked,
      createdAt: meta.createdAt,
      lastActivity: Math.max(meta.createdAt, ...members.map((m) => m.lastSeen || 0)),
      players: playerCount,
      events: feedLen,
      members,
    };
  }));

  return rooms.filter(Boolean).sort((a, b) => b.lastActivity - a.lastActivity);
}

async function adminCloseRoom(id) {
  const meta = await getMeta(String(id));
  if (!meta) throw new RoomError('room_not_found', 404);
  await deleteRoom(meta);
}

// Пакетное добавление (поиск по клану в комнате). Дубли и переполнение не роняют весь пакет.
async function addPlayersBatch(user, players) {
  let added = 0;
  const skipped = [];
  for (const p of players) {
    try {
      await addPlayer(user, p);
      added++;
    } catch (err) {
      if (!(err instanceof RoomError)) throw err;
      skipped.push({ bmId: p.bmId ? String(p.bmId) : null, reason: err.reason });
      if (err.reason === 'players_full') break;
    }
  }
  return { added, skipped };
}

module.exports = {
  RoomError,
  listRooms,
  adminCloseRoom,
  addPlayersBatch,
  createRoom,
  peekRoom,
  joinRoom,
  leaveRoom,
  setLocked,
  rotateCode,
  kickMember,
  addPlayer,
  removePlayer,
  getState,
  getUserRoomId,
  MAX_MEMBERS,
  MAX_PLAYERS,
};
