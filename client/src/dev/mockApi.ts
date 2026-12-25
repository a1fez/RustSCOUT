// ДЕМО-РЕЖИМ: мок-бэкенд прямо в браузере. Только для `npm run dev` — в прод-сборку
// не попадает (подключается из main.tsx под import.meta.env.DEV).
//
// Подменяет window.fetch для /api/*: вход через Steam, поиск, отслеживание, папки,
// комнаты «Сессии» и админка работают без сервера, Redis и Postgres.
// Состояние живёт в памяти и сбрасывается при перезагрузке страницы.
// Игроки сами «гуляют» по серверам каждые ~12с — чтобы были видны события.

import type { PlayerData } from '../cardContainer/player';
import { mockActivity } from './mockPlayers';

import { disableDemo } from './demo';

// ───────────────────────── Данные ─────────────────────────

const SERVERS = [
  { id: '101', name: 'Rusty Moose |US Main|', players: 412, maxPlayers: 450 },
  { id: '102', name: 'Rustafied.com - EU Medium', players: 260, maxPlayers: 300 },
  { id: '103', name: 'Reddit.com/r/PlayRust - EU Monthly', players: 188, maxPlayers: 250 },
  { id: '104', name: 'Stevious 2X Monthly', players: 340, maxPlayers: 400 },
  { id: '105', name: 'Facepunch EU Hapis', players: 97, maxPlayers: 200 },
  { id: '106', name: 'Vital Main | Weekly', players: 221, maxPlayers: 300 },
];
const serverName = (id: string | null) => SERVERS.find((s) => s.id === id)?.name ?? null;

const NAMES = [
  '[WOLF] Grizzly', '[WOLF] Lynx', 'WOLF | Fang', '[WOLF] Howl', 'Tundra (wolf)',
  '[KRAB] Pincer', 'KRAB.Shell', '[KRAB] Tide', 'Sandy KRAB',
  '[NOVA] Pulsar', '[NOVA] Quasar', 'NOVA | Orbit',
  'Mock Raider', 'Sleeper', 'kirill', 'xX_Raid_Xx', 'BaseBuilder', 'Rocketman',
  'night_owl', 'Doorcamper', 'Satchel Sam', 'Hazmat Hank', 'Tea Enjoyer', 'Bush Wookie',
];

interface MockPlayer { bmId: string; steamId: string; name: string; serverId: string | null }

let seed = 7;
const rand = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = <T,>(arr: T[]) => arr[Math.floor(rand() * arr.length)];

const PLAYERS: MockPlayer[] = NAMES.map((name, i) => ({
  bmId: String(900000 + i),
  steamId: `765611981000000${String(i).padStart(2, '0')}`,
  name,
  serverId: rand() < 0.75 ? pick(SERVERS).id : null,
}));
const byBm = (bmId: string) => PLAYERS.find((p) => p.bmId === bmId);
const bySteam = (steamId: string) => PLAYERS.find((p) => p.steamId === steamId);

// Каждые 12с пара игроков меняет сервер / выходит / заходит
window.setInterval(() => {
  for (let i = 0; i < 3; i++) {
    const p = pick(PLAYERS);
    const r = rand();
    p.serverId = r < 0.2 ? null : r < 0.55 && p.serverId ? p.serverId : pick(SERVERS).id;
  }
  // Отслеживаемые игроки двигаются чаще — чтобы журнал отслеживания получал события
  tracked.forEach((_t, steamId) => {
    const p = bySteam(steamId);
    if (!p || rand() > 0.45) return;
    const r = rand();
    p.serverId = r < 0.3 ? null : pick(SERVERS.filter((x) => x.id !== p.serverId)).id;
  });
}, 12000);

function toPlayerData(p: MockPlayer, i = Number(p.bmId) % 100): PlayerData {
  const srv = p.serverId;
  return {
    steamId: p.steamId,
    bmId: p.bmId,
    bmName: p.name,
    isOnline: Boolean(srv),
    steam: {
      personaname: p.name,
      avatarfull: '',
      profileurl: `https://steamcommunity.com/profiles/${p.steamId}`,
      personastate: srv ? 1 : i % 3 === 0 ? 1 : 0,
    },
    battleMetrics: {
      playtime: 300 + ((i * 137) % 3000),
      sessions: 40 + ((i * 31) % 600),
      firstSeen: '14.03.2021',
      lastSeen: '24.12.2026',
      identifier: [],
    },
    currentServer: srv ? { id: srv, name: serverName(srv)! } : null,
    servers: SERVERS.slice(0, 3 + (i % 3)).map((s, k) => ({
      serverId: s.id, name: s.name, timePlayedSeconds: (900 - k * 230 - i) * 3600, lastSeen: '2' + k + '.12.2026',
    })),
    nicknames: [p.name, p.name.replace(/[[\]]/g, '').toLowerCase(), `old_${i}`],
  };
}

// ───────────────────────── Пользователь и папки ─────────────────────────

const ME = {
  name: 'Demo Admin',
  steamId: '76561198000000099',
  avatarfull: '',
  profileUrl: 'https://steamcommunity.com/profiles/76561198000000099',
  linkedAt: '25.12.2026',
  plan: 'FREE',
  isAdmin: true,
};
const meMember = () => ({ steamId: ME.steamId, name: ME.name, avatar: '' });

const member = (p: MockPlayer) => ({ key: p.steamId, bmId: p.bmId, steamId: p.steamId, name: p.name, avatar: '' });
let GROUPS: unknown[] = [
  { id: 'demo-wolf', name: 'Клан WOLF', color: '#38bdf8', createdAt: Date.now(), members: PLAYERS.slice(0, 5).map(member) },
  { id: 'demo-neigh', name: 'Соседи', color: '#f59e0b', createdAt: Date.now(), members: [PLAYERS[12], PLAYERS[13], PLAYERS[17]].map(member) },
  { id: 'demo-krab', name: 'KRAB', color: '#f472b6', createdAt: Date.now(), members: PLAYERS.slice(5, 9).map(member) },
];

// ───────────────────────── История поиска и оповещения ─────────────────────────

let HISTORY: unknown[] = PLAYERS.slice(0, 26).map((p, i) => {
  const mode = i % 4 === 0 ? 'nick' : i % 3 === 0 ? 'bm' : 'steam';
  const found = i % 7 !== 5;
  return {
    id: `h-${i}`, mode, query: mode === 'nick' ? p.name : mode === 'bm' ? p.bmId : p.steamId,
    bmId: p.bmId, serverId: p.serverId, serverName: serverName(p.serverId), found,
    playerName: found ? p.name : null, avatar: null, searchedAt: Date.now() - i * 5.5 * 3600_000 - i * 17 * 60_000,
  };
});

type AnnKind = 'info' | 'update' | 'alert';
let ANNS = [
  {
    id: 'demo-ann-1', kind: 'alert' as AnnKind, color: '#f59e0b', title: 'Техработы', message: 'Сегодня в 03:00 МСК — 10 минут без обновления статусов. Отслеживание продолжится само.',
    createdAt: Date.now() - 40 * 60_000, expiresAt: Date.now() + 20 * 3600_000, author: { steamId: ME.steamId, name: ME.name }, seenBy: new Set<string>(), clearedBy: new Set<string>(), baseViews: 214,
  },
  {
    id: 'demo-ann-2', kind: 'info' as AnnKind, color: '#ec4899', title: 'RustScout', message: 'Попробуйте комнаты во вкладке «Сессия» — общий список игроков для всей команды.',
    createdAt: Date.now() - 5 * 3600_000, expiresAt: Date.now() + 6 * 24 * 3600_000, author: { steamId: ME.steamId, name: ME.name }, seenBy: new Set<string>(), clearedBy: new Set<string>(), baseViews: 1290,
  },
];

// ───────────────────────── Отслеживание ─────────────────────────

const tracked = new Map<string, { initialServerId: string | null }>(); // steamId -> …

// ───────────────────────── Комнаты ─────────────────────────

interface RMember { steamId: string; name: string; avatar: string; joinedAt: number; lastSeen: number; bot?: boolean }
interface RPlayer { key: string; steamId: string; bmId: string; name: string; addedBy: { steamId: string; name: string }; addedAt: number; lastServerId: string | null }
interface RFeed { id: string; at: number; type: string; actor?: string; target?: string; from?: string | null; to?: string | null }
interface Room {
  id: string; code: string; name: string; ownerSteamId: string; locked: boolean; createdAt: number;
  members: RMember[]; players: RPlayer[]; feed: RFeed[]; banned: Set<string>;
}

const rooms = new Map<string, Room>();
let myRoomId: string | null = null;
const ALPH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const code = () => Array.from({ length: 8 }, () => ALPH[Math.floor(Math.random() * ALPH.length)]).join('');
const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
const feed = (r: Room, e: Omit<RFeed, 'id' | 'at'>) => { r.feed.unshift({ id: uid(), at: Date.now(), ...e }); r.feed = r.feed.slice(0, 60); };

const FRIENDS: Omit<RMember, 'joinedAt' | 'lastSeen'>[] = [
  { steamId: '76561198000000201', name: 'Kostya', avatar: '', bot: true },
  { steamId: '76561198000000202', name: 'Lera_rust', avatar: '', bot: true },
  { steamId: '76561198000000203', name: 'Bobr', avatar: '', bot: true },
];

function addRoomPlayer(r: Room, p: MockPlayer, by: { steamId: string; name: string }, at = Date.now()) {
  r.players.unshift({ key: p.steamId, steamId: p.steamId, bmId: p.bmId, name: p.name, addedBy: by, addedAt: at, lastServerId: p.serverId });
}

// Новая комната сразу «обжитая»: пара друзей, несколько игроков и лента — чтобы было что щупать.
function makeRoom(name: string, ownerIsMe: boolean): Room {
  const now = Date.now();
  const r: Room = {
    id: uid(), code: code(), name, ownerSteamId: ownerIsMe ? ME.steamId : FRIENDS[0].steamId, locked: false, createdAt: now - 40 * 60000,
    members: [], players: [], feed: [], banned: new Set(),
  };
  const friends = FRIENDS.map((f, i) => ({ ...f, joinedAt: now - (35 - i * 8) * 60000, lastSeen: i === 2 ? now - 5 * 60000 : now }));
  r.members = ownerIsMe
    ? [{ ...meMember(), joinedAt: now - 40 * 60000, lastSeen: now }, ...friends]
    : [...friends, { ...meMember(), joinedAt: now, lastSeen: now }];
  feed(r, { type: 'create', actor: ownerIsMe ? ME.name : FRIENDS[0].name });
  friends.forEach((f) => feed(r, { type: 'join', actor: f.name }));
  [0, 1, 5, 12, 14].forEach((idx, k) => {
    const by = k % 2 ? friends[1] : friends[0];
    addRoomPlayer(r, PLAYERS[idx], { steamId: by.steamId, name: by.name }, now - (30 - k * 5) * 60000);
    feed(r, { type: 'add', actor: by.name, target: PLAYERS[idx].name });
  });
  if (!ownerIsMe) feed(r, { type: 'join', actor: ME.name });
  rooms.set(r.id, r);
  return r;
}

// Комната, в которую ведёт любой введённый код (кроме кодов своих комнат) — «комната друзей».
// Существует и без вас — её видно в админке.
let friendsRoom: Room | null = null;
function ensureFriendsRoom(): Room {
  if (!friendsRoom) {
    friendsRoom = makeRoom('Вечерний рейд', false);
    friendsRoom.members = friendsRoom.members.filter((m) => m.steamId !== ME.steamId);
    friendsRoom.feed = friendsRoom.feed.filter((e) => e.actor !== ME.name);
  }
  return friendsRoom;
}

function roomState(r: Room) {
  const now = Date.now();
  const me = r.members.find((m) => m.steamId === ME.steamId);
  if (me) me.lastSeen = now;
  // Друзья-боты то на странице, то нет
  r.members.forEach((m) => { if (m.bot && Math.random() < 0.1) m.lastSeen = Math.random() < 0.7 ? now : now - 60000; });

  // Переходы игроков -> лента
  for (const p of r.players) {
    const cur = byBm(p.bmId)?.serverId ?? null;
    if (cur === p.lastServerId) continue;
    feed(r, !p.lastServerId
      ? { type: 'p_online', target: p.name, to: serverName(cur) }
      : !cur
      ? { type: 'p_left', target: p.name, from: serverName(p.lastServerId) }
      : { type: 'p_switched', target: p.name, from: serverName(p.lastServerId), to: serverName(cur) });
    p.lastServerId = cur;
  }

  return {
    room: { id: r.id, name: r.name, code: r.code, locked: r.locked, createdAt: r.createdAt, isOwner: r.ownerSteamId === ME.steamId },
    me: ME.steamId,
    members: r.members.map((m) => ({
      steamId: m.steamId, name: m.name, avatar: m.avatar, joinedAt: m.joinedAt,
      isOwner: m.steamId === r.ownerSteamId, present: now - m.lastSeen < 25000,
    })),
    players: r.players.map((p) => {
      const sid = byBm(p.bmId)?.serverId ?? null;
      return {
        key: p.key, steamId: p.steamId, bmId: p.bmId, name: p.name, avatar: '',
        profileUrl: `https://steamcommunity.com/profiles/${p.steamId}`,
        addedBy: p.addedBy, addedAt: p.addedAt, isOnline: Boolean(sid), serverId: sid, serverName: serverName(sid),
        canRemove: p.addedBy.steamId === ME.steamId || r.ownerSteamId === ME.steamId,
      };
    }),
    feed: r.feed,
    limits: { members: 8, players: 20 },
  };
}

const myRoom = () => (myRoomId ? rooms.get(myRoomId) ?? null : null);

function leaveMyRoom() {
  const r = myRoom();
  if (!r) return;
  r.members = r.members.filter((m) => m.steamId !== ME.steamId);
  feed(r, { type: 'leave', actor: ME.name });
  if (r.ownerSteamId === ME.steamId && r.members[0]) {
    r.ownerSteamId = r.members[0].steamId;
    feed(r, { type: 'owner', actor: r.members[0].name });
  }
  myRoomId = null;
}

// ───────────────────────── Админка ─────────────────────────

const ROUTES = [
  ['GET', '/api/player/76561198100000003'], ['POST', '/api/status'], ['POST', '/api/status'], ['POST', '/api/status'],
  ['GET', '/api/players/search'], ['GET', '/api/servers'], ['GET', '/api/live-stats'], ['GET', '/api/player/bm/900004'],
  ['POST', '/api/track'], ['GET', '/api/rooms/state'], ['GET', '/api/rooms/state'], ['GET', '/api/players/clan'],
  ['GET', '/api/me'], ['POST', '/api/rooms/players'],
];
const IPS = [
  { ip: '185.12.44.7', country: 'RU', agent: 'Chrome · Windows', user: { steamId: '76561198000000201', name: 'Kostya' } },
  { ip: '91.204.18.33', country: 'UA', agent: 'Firefox · Linux', user: null },
  { ip: '77.88.21.9', country: 'RU', agent: 'Safari · iOS', user: { steamId: '76561198000000202', name: 'Lera_rust' } },
  { ip: '5.44.120.201', country: 'DE', agent: 'Chrome · Android', user: null },
  { ip: '203.0.113.50', country: 'US', agent: 'python-requests', user: null },
  { ip: '46.39.230.12', country: 'KZ', agent: 'Edge · Windows', user: { steamId: '76561198000000203', name: 'Bobr' } },
];
const LOG: Record<string, unknown>[] = [];
(function seedLog() {
  const now = Date.now();
  for (let i = 0; i < 1400; i++) {
    const at = now - Math.floor(Math.pow(Math.random(), 1.4) * 60 * 60000);
    const src = IPS[Math.random() < 0.3 ? 4 : Math.floor(Math.random() * IPS.length)];
    const [method, path] = src.agent.startsWith('python') ? ['GET', '/api/player/76561198' + Math.floor(Math.random() * 1e8)] : pick(ROUTES);
    const status = src.agent.startsWith('python') && Math.random() < 0.4 ? 429 : Math.random() < 0.04 ? 404 : Math.random() < 0.01 ? 502 : 200;
    LOG.push({ at, method, path, status, ms: 8 + Math.floor(Math.random() * (path.includes('player/') ? 900 : 60)), ...src, clientId: null });
  }
  LOG.sort((a, b) => (b.at as number) - (a.at as number));
})();

function topBy(entries: Record<string, unknown>[], key: (e: Record<string, unknown>) => string | null, n = 10) {
  const map = new Map<string, { key: string; count: number; last: number; errors: number }>();
  for (const e of entries) {
    const k = key(e);
    if (!k) continue;
    const cur = map.get(k) || { key: k, count: 0, last: 0, errors: 0 };
    cur.count++; cur.last = Math.max(cur.last, e.at as number); if ((e.status as number) >= 400) cur.errors++;
    map.set(k, cur);
  }
  return [...map.values()].sort((a, b) => b.count - a.count).slice(0, n);
}

function adminRooms() {
  const now = Date.now();
  ensureFriendsRoom();
  return [...rooms.values()].filter((r) => r.members.length > 0).map((r) => ({
    id: r.id, name: r.name, code: r.code, locked: r.locked, createdAt: r.createdAt,
    lastActivity: Math.max(...r.members.map((m) => m.lastSeen)), players: r.players.length, events: r.feed.length,
    members: r.members.map((m) => ({ steamId: m.steamId, name: m.name, avatar: m.avatar, isOwner: m.steamId === r.ownerSteamId, present: now - m.lastSeen < 25000, lastSeen: m.lastSeen })),
  }));
}

// ───────────────────────── Маршрутизация ─────────────────────────

type Handler = (m: RegExpMatchArray, body: Record<string, unknown>, url: URL) => [number, unknown] | unknown;
const ok = (data: unknown) => ({ success: true, data });
const fail = (status: number, reason: string): [number, unknown] => [status, { success: false, reason }];

const ROUTES_TABLE: [string, RegExp, Handler][] = [
  ['GET', /^\/api\/me$/, () => [200, ME]],
  ['GET', /^\/api\/geo$/, () => [200, { country: null }]],
  ['POST', /^\/api\/auth\/logout$/, () => { setTimeout(disableDemo, 50); return [200, { success: true }]; }],
  ['GET', /^\/api\/servers$/, () => ok(SERVERS)],
  ['GET', /^\/api\/live-stats$/, () => ok({ servers: 300, players: 48213 + Math.floor(Math.random() * 300), updatedAt: Date.now() - 8000 })],

  // Поиск
  ['GET', /^\/api\/players\/search$/, (_m, _b, url) => {
    const q = (url.searchParams.get('q') || '').toLowerCase();
    return ok(PLAYERS.filter((p) => p.name.toLowerCase().includes(q)).slice(0, 10)
      .map((p) => ({ bmId: p.bmId, name: p.name, serverId: p.serverId, serverName: serverName(p.serverId), isOnline: Boolean(p.serverId) })));
  }],
  ['GET', /^\/api\/players\/clan$/, (_m, _b, url) => {
    const tag = (url.searchParams.get('tag') || '').trim();
    if (tag.length < 2 || tag.length > 8) return fail(400, 'bad_tag');
    const esc = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(^|[^\\p{L}\\p{N}])${esc}($|[^\\p{L}\\p{N}])`, 'iu');
    return ok(PLAYERS.filter((p) => re.test(p.name))
      .map((p) => ({ bmId: p.bmId, name: p.name, serverId: p.serverId, serverName: serverName(p.serverId), isOnline: Boolean(p.serverId) })));
  }],
  ['GET', /^\/api\/player\/(\d+)\/activity$/, (m) => ok(mockActivity(Number(m[1]) % 97, 30).map((d) => ({ day: d.date, minutes: d.hours })))],
  ['GET', /^\/api\/player\/bm\/(\d+)$/, (m) => {
    const p = byBm(m[1]);
    return p ? [200, { matched: true, ...toPlayerData(p) }] : [404, { matched: false, reason: 'bm_player_not_found' }];
  }],
  ['GET', /^\/api\/player\/(\d+)$/, (m) => {
    // Любой SteamID находится: известный — как есть, неизвестный — случайный игрок с этим ID
    const p = bySteam(m[1]) ?? { ...pick(PLAYERS), steamId: m[1] };
    return [200, { matched: true, ...toPlayerData(p) }];
  }],

  // Отслеживание
  ['POST', /^\/api\/track$/, (_m, b) => {
    const p = bySteam(String(b.steamId)) ?? byBm(String(b.bmId));
    tracked.set(String(b.steamId), { initialServerId: (b.serverId as string) || p?.serverId || null });
    return { success: true, expiresAt: Date.now() + Number(b.durationMs || 0) };
  }],
  ['POST', /^\/api\/untrack$/, (_m, b) => { tracked.delete(String(b.steamId)); return { success: true }; }],
  ['POST', /^\/api\/status$/, () => ok([...tracked.entries()].map(([steamId, t]) => {
    const p = bySteam(steamId) ?? PLAYERS[0];
    const cur = p.serverId;
    return {
      steamId, bmId: p.bmId, personaname: p.name, initialServerId: t.initialServerId, serverId: t.initialServerId,
      isOnline: Boolean(cur), currentServerId: cur, onInitialServer: cur === t.initialServerId,
      hasLeftInitialServer: Boolean(cur && t.initialServerId && cur !== t.initialServerId),
      currentServerName: serverName(cur), initialServerName: serverName(t.initialServerId), serverName: serverName(t.initialServerId),
    };
  }))],

  // История поиска (вошедший): в демо стартует с пары десятков записей за несколько дней
  ['GET', /^\/api\/history$/, () => ok({ items: HISTORY })],
  ['PUT', /^\/api\/history$/, (_m, b) => { HISTORY = ((b.items as unknown[]) || []).slice(0, 100); return { success: true }; }],

  // Оповещения
  ['GET', /^\/api\/announcements$/, () => ok(ANNS.filter((a) => (!a.expiresAt || a.expiresAt > Date.now()) && !a.clearedBy.has(ME.steamId))
    .map((a) => ({ id: a.id, kind: a.kind, color: a.color, title: a.title, message: a.message, createdAt: a.createdAt, seen: a.seenBy.has(ME.steamId) })))],
  ['POST', /^\/api\/announcements\/seen$/, (_m, b) => {
    ((b.ids as string[]) || []).forEach((id) => ANNS.find((a) => a.id === id)?.seenBy.add(ME.steamId));
    return { success: true };
  }],
  ['POST', /^\/api\/announcements\/clear$/, (_m, b) => {
    ((b.ids as string[]) || []).forEach((id) => { const a = ANNS.find((x) => x.id === id); a?.seenBy.add(ME.steamId); a?.clearedBy.add(ME.steamId); });
    return { success: true };
  }],
  ['GET', /^\/api\/admin\/announcements$/, () => ok(ANNS.map((a) => ({ ...a, seenBy: undefined, clearedBy: undefined, views: a.seenBy.size + a.baseViews })))],
  ['POST', /^\/api\/admin\/announcements$/, (_m, b) => {
    const message = String(b.message || '').trim().slice(0, 500);
    if (!message) return fail(400, 'empty_message');
    const hours = Number(b.ttlHours) || 24;
    const item = {
      id: uid(), kind: (['info', 'update', 'alert'].includes(String(b.kind)) ? b.kind : 'info') as AnnKind,
      title: String(b.title || '').trim().slice(0, 60) || 'RustScout', message, createdAt: Date.now(),
      color: /^#[0-9a-f]{6}$/i.test(String(b.color)) ? String(b.color) : '#38bdf8',
      expiresAt: Date.now() + hours * 3600_000, author: { steamId: ME.steamId, name: ME.name }, seenBy: new Set<string>(), clearedBy: new Set<string>(), baseViews: 0,
    };
    ANNS.unshift(item);
    return ok(item);
  }],
  ['DELETE', /^\/api\/admin\/announcements\/(.+)$/, (m) => { ANNS = ANNS.filter((a) => a.id !== m[1]); return { success: true }; }],

  // Папки
  ['GET', /^\/api\/groups$/, () => ok({ groups: GROUPS, updatedAt: new Date().toISOString() })],
  ['PUT', /^\/api\/groups$/, (_m, b) => { GROUPS = (b.groups as unknown[]) || []; return ok({ groups: GROUPS }); }],

  // Комнаты
  ['GET', /^\/api\/rooms\/peek\/(\w+)$/, (m) => {
    const r = [...rooms.values()].find((x) => x.code === m[1].toUpperCase());
    return ok({ name: r?.name ?? 'Вечерний рейд', members: r?.members.length ?? 3, maxMembers: 8, locked: r?.locked ?? false });
  }],
  ['GET', /^\/api\/rooms\/current$/, () => ok(myRoom() ? roomState(myRoom()!) : null)],
  ['GET', /^\/api\/rooms\/state$/, () => (myRoom() ? ok(roomState(myRoom()!)) : fail(404, 'not_in_room'))],
  ['POST', /^\/api\/rooms\/?$/, (_m, b) => {
    leaveMyRoom();
    const r = makeRoom(String(b.name || '').trim() || 'Demo Admin room', true);
    myRoomId = r.id;
    return ok(roomState(r));
  }],
  ['POST', /^\/api\/rooms\/join$/, (_m, b) => {
    const c = String(b.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (c.length !== 8) return fail(400, 'invalid_code');
    let r = [...rooms.values()].find((x) => x.code === c);
    if (!r) r = ensureFriendsRoom();
    if (r.banned.has(ME.steamId)) return fail(403, 'banned');
    if (r.locked && !r.members.some((m) => m.steamId === ME.steamId)) return fail(403, 'room_locked');
    if (myRoomId !== r.id) leaveMyRoom();
    if (!r.members.some((m) => m.steamId === ME.steamId)) { r.members.push({ ...meMember(), joinedAt: Date.now(), lastSeen: Date.now() }); feed(r, { type: 'join', actor: ME.name }); }
    myRoomId = r.id;
    return ok(roomState(r));
  }],
  ['POST', /^\/api\/rooms\/leave$/, () => { leaveMyRoom(); return ok(null); }],
  ['POST', /^\/api\/rooms\/lock$/, (_m, b) => {
    const r = myRoom(); if (!r) return fail(404, 'not_in_room');
    if (r.ownerSteamId !== ME.steamId) return fail(403, 'not_owner');
    r.locked = Boolean(b.locked); feed(r, { type: r.locked ? 'lock' : 'unlock', actor: ME.name });
    return ok(roomState(r));
  }],
  ['POST', /^\/api\/rooms\/rotate$/, () => {
    const r = myRoom(); if (!r) return fail(404, 'not_in_room');
    if (r.ownerSteamId !== ME.steamId) return fail(403, 'not_owner');
    r.code = code(); feed(r, { type: 'rotate', actor: ME.name });
    return ok(roomState(r));
  }],
  ['POST', /^\/api\/rooms\/kick$/, (_m, b) => {
    const r = myRoom(); if (!r) return fail(404, 'not_in_room');
    if (r.ownerSteamId !== ME.steamId) return fail(403, 'not_owner');
    const target = r.members.find((m) => m.steamId === b.steamId);
    if (!target) return fail(404, 'invalid_target');
    r.members = r.members.filter((m) => m !== target); r.banned.add(target.steamId);
    feed(r, { type: 'kick', actor: ME.name, target: target.name });
    return ok(roomState(r));
  }],
  ['POST', /^\/api\/rooms\/players\/batch$/, (_m, b) => {
    const r = myRoom(); if (!r) return fail(404, 'not_in_room');
    let added = 0; const skipped: unknown[] = [];
    for (const id of (b.bmIds as string[]) || []) {
      const p = byBm(String(id));
      if (!p) continue;
      if (r.players.some((x) => x.bmId === p.bmId)) { skipped.push({ bmId: id, reason: 'already_added' }); continue; }
      if (r.players.length >= 20) { skipped.push({ bmId: id, reason: 'players_full' }); break; }
      addRoomPlayer(r, p, { steamId: ME.steamId, name: ME.name }); feed(r, { type: 'add', actor: ME.name, target: p.name }); added++;
    }
    return ok({ ...roomState(r), batch: { added, skipped, notFound: 0 } });
  }],
  ['POST', /^\/api\/rooms\/players$/, (_m, b) => {
    const r = myRoom(); if (!r) return fail(404, 'not_in_room');
    const p = b.bmId ? byBm(String(b.bmId)) : bySteam(String(b.steamId)) ?? { ...pick(PLAYERS), steamId: String(b.steamId) };
    if (!p) return fail(404, 'bm_player_not_found');
    if (r.players.some((x) => x.key === p.steamId)) return fail(409, 'already_added');
    if (r.players.length >= 20) return fail(403, 'players_full');
    addRoomPlayer(r, p, { steamId: ME.steamId, name: ME.name }); feed(r, { type: 'add', actor: ME.name, target: p.name });
    return ok(roomState(r));
  }],
  ['DELETE', /^\/api\/rooms\/players\/(.+)$/, (m) => {
    const r = myRoom(); if (!r) return fail(404, 'not_in_room');
    const key = decodeURIComponent(m[1]);
    const p = r.players.find((x) => x.key === key); if (!p) return fail(404, 'invalid_target');
    r.players = r.players.filter((x) => x !== p); feed(r, { type: 'remove', actor: ME.name, target: p.name });
    return ok(roomState(r));
  }],

  // Админка
  ['GET', /^\/api\/admin\/overview$/, () => {
    const now = Date.now();
    const hour = LOG.filter((e) => now - (e.at as number) < 3600000);
    const minuteNow = Math.floor(now / 60000);
    const perMinute = Array.from({ length: 60 }, (_, i) => {
      const minute = (minuteNow - 59 + i) * 60000;
      return { minute, count: hour.filter((e) => (e.at as number) >= minute && (e.at as number) < minute + 60000).length };
    });
    const ar = adminRooms();
    return ok({
      requests5m: LOG.filter((e) => now - (e.at as number) < 300000).length,
      requests1h: hour.length,
      errors1h: hour.filter((e) => (e.status as number) >= 400).length,
      rateLimited1h: hour.filter((e) => e.status === 429).length,
      uniqueIps1h: new Set(hour.map((e) => e.ip)).size,
      users1h: new Set(hour.filter((e) => e.user).map((e) => (e.user as { steamId: string }).steamId)).size,
      avgMs1h: Math.round(hour.reduce((s, e) => s + (e.ms as number), 0) / Math.max(1, hour.length)),
      perMinute,
      topIps: topBy(hour, (e) => e.ip as string).map((t) => ({ ...t, ...IPS.find((x) => x.ip === t.key)! , key: t.key })),
      topUsers: topBy(hour, (e) => (e.user as { steamId: string } | null)?.steamId ?? null)
        .map((t) => ({ ...t, name: IPS.find((x) => x.user?.steamId === t.key)?.user?.name ?? t.key })),
      topRoutes: topBy(hour, (e) => `${e.method} ${(e.path as string).replace(/\/\d{3,}/g, '/:id')}`, 12),
      countries: topBy(hour, (e) => (e.country as string) || '??', 12),
      rooms: {
        active: ar.length,
        members: ar.reduce((s, r) => s + r.members.length, 0),
        present: ar.reduce((s, r) => s + r.members.filter((m) => m.present).length, 0),
        players: ar.reduce((s, r) => s + r.players, 0),
      },
      logSize: LOG.length,
      oldestAt: LOG[LOG.length - 1]?.at ?? null,
    });
  }],
  ['GET', /^\/api\/admin\/requests$/, (_m, _b, url) => {
    const q = (url.searchParams.get('q') || '').toLowerCase();
    const st = url.searchParams.get('status') || '';
    const onlyUsers = url.searchParams.get('user') === '1';
    let items = LOG;
    if (q) items = items.filter((e) => (e.path as string).toLowerCase().includes(q) || (e.ip as string).includes(q)
      || String(e.country).toLowerCase() === q
      || (e.user && ((e.user as { name: string }).name.toLowerCase().includes(q) || (e.user as { steamId: string }).steamId.includes(q))));
    if (st) items = items.filter((e) => String(e.status)[0] === st[0]);
    if (onlyUsers) items = items.filter((e) => e.user);
    return ok({ total: items.length, items: items.slice(0, Number(url.searchParams.get('limit')) || 300) });
  }],
  ['GET', /^\/api\/admin\/rooms$/, () => ok(adminRooms())],
  ['POST', /^\/api\/admin\/rooms\/([^/]+)\/close$/, (m) => {
    rooms.delete(m[1]);
    if (myRoomId === m[1]) myRoomId = null;
    if (friendsRoom?.id === m[1]) friendsRoom = null;
    return { success: true };
  }],
];

// Живой журнал админки: пока демо открыто, «приходят» новые запросы.
window.setInterval(() => {
  for (let i = 0; i < 1 + Math.floor(Math.random() * 4); i++) {
    const src = pick(IPS);
    const [method, path] = pick(ROUTES);
    LOG.unshift({ at: Date.now(), method, path, status: Math.random() < 0.05 ? 404 : 200, ms: 10 + Math.floor(Math.random() * 80), ...src, clientId: null });
  }
  if (LOG.length > 5000) LOG.length = 5000;
}, 3000);

export function installMockApi() {
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, window.location.origin);
    const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    if (!url.pathname.startsWith('/api/')) return realFetch(input, init);

    const route = ROUTES_TABLE.find(([mth, re]) => mth === method && re.test(url.pathname));
    await new Promise((r) => setTimeout(r, 150 + Math.random() * 250)); // как будто сеть
    if (init?.signal?.aborted) throw new DOMException('Aborted', 'AbortError');

    if (!route) {
      console.warn('[demo] нет мока для', method, url.pathname);
      return new Response(JSON.stringify({ success: false, reason: 'demo_no_mock' }), { status: 501 });
    }
    let body: Record<string, unknown> = {};
    try { body = init?.body ? JSON.parse(String(init.body)) : {}; } catch { /* not json */ }

    const result = route[2](url.pathname.match(route[1])!, body, url);
    const [status, payload] = Array.isArray(result) && typeof result[0] === 'number' && result.length === 2 ? result : [200, result];
    return new Response(JSON.stringify(payload), { status, headers: { 'Content-Type': 'application/json' } });
  };
  console.info('%c[RustScout] Демо-режим: ответы сервера подменены моками', 'color:#3fcf73');
}
