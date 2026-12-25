// Оповещения от администрации: админ отправляет их из админ-панели, игроки
// видят в колокольчике навбара. Открыл колокольчик — оповещение прочитано (значок
// гаснет), но остаётся в списке, пока игрок сам не нажмёт «Очистить».
//
// Redis:
//   announce:list          — JSON-массив оповещений (новые первыми, не больше MAX)
//   announce:<id>:seen     — SET прочитавших (steam:<id> или client:<id>): счётчик
//                             просмотров + прочитанность на всех устройствах вошедшего
//   announce:<id>:cleared  — SET тех, кто убрал оповещение кнопкой «Очистить»
//   TTL обоих = время жизни оповещения.

const crypto = require('crypto');
const redis = require('../redis.js');

const LIST_KEY = 'announce:list';
const seenKey = (id) => `announce:${id}:seen`;
const clearedKey = (id) => `announce:${id}:cleared`;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const KIND_COLORS = { info: '#38bdf8', update: '#8b5cf6', alert: '#f59e0b' };
const MAX = 30;
const MAX_TEXT = 500;
const MAX_TITLE = 60;
const KINDS = new Set(['info', 'update', 'alert']);
const DEFAULT_TTL_H = 24 * 7;
const MAX_TTL_H = 24 * 30;

const clean = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max) : '');

async function readAll() {
  try {
    const list = JSON.parse((await redis.get(LIST_KEY)) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

const alive = (a, now = Date.now()) => !a.expiresAt || a.expiresAt > now;

/** Кто смотрит: вошедший — по SteamID (общий для всех устройств), гость — по clientId. */
function viewerOf(req) {
  if (req.user?.steamId) return `steam:${req.user.steamId}`;
  const cid = String(req.get('x-client-id') || '').slice(0, 64);
  return /^[\w-]{8,64}$/.test(cid) ? `client:${cid}` : null;
}

const publicView = (a, seen) => ({
  id: a.id, kind: a.kind, color: a.color || KIND_COLORS[a.kind] || KIND_COLORS.info,
  title: a.title, message: a.message, createdAt: a.createdAt, seen,
});

/** Активные оповещения для игрока: без убранных им, с пометкой «прочитано». */
async function listForViewer(viewer) {
  const list = (await readAll()).filter((a) => alive(a));
  if (!viewer || list.length === 0) return list.map((a) => publicView(a, false));
  const multi = redis.multi();
  list.forEach((a) => { multi.sIsMember(seenKey(a.id), viewer); multi.sIsMember(clearedKey(a.id), viewer); });
  const flags = (await multi.exec()).map((f) => Boolean(Number(f)));
  return list
    .map((a, i) => ({ a, seen: flags[i * 2], cleared: flags[i * 2 + 1] }))
    .filter((x) => !x.cleared)
    .map((x) => publicView(x.a, x.seen));
}

async function addViewer(keyFn, viewer, ids) {
  if (!viewer) return;
  const known = new Map((await readAll()).map((a) => [a.id, a]));
  const multi = redis.multi();
  let any = false;
  for (const id of ids.slice(0, MAX)) {
    const a = known.get(String(id));
    if (!a || !alive(a)) continue;
    multi.sAdd(keyFn(a.id), viewer);
    if (a.expiresAt) multi.pExpireAt(keyFn(a.id), a.expiresAt + 60_000);
    any = true;
  }
  if (any) await multi.exec();
}

const markSeen = (viewer, ids) => addViewer(seenKey, viewer, ids);
// «Очистить» = ещё и просмотр (если игрок не открывал оповещение раньше)
const markCleared = async (viewer, ids) => { await markSeen(viewer, ids); await addViewer(clearedKey, viewer, ids); };

async function create({ title, message, kind, color, ttlHours }, author) {
  const text = clean(message, MAX_TEXT);
  if (!text) {
    const err = new Error('empty_message');
    err.status = 400;
    throw err;
  }
  const hours = ttlHours === 0 ? 0 : Math.min(MAX_TTL_H, Math.max(1, Number(ttlHours) || DEFAULT_TTL_H));
  const now = Date.now();
  const k = KINDS.has(kind) ? kind : 'info';
  const item = {
    id: crypto.randomUUID(),
    kind: k,
    color: COLOR_RE.test(String(color)) ? String(color).toLowerCase() : KIND_COLORS[k],
    title: clean(title, MAX_TITLE) || 'RustScout',
    message: text,
    createdAt: now,
    expiresAt: hours === 0 ? null : now + hours * 3600_000,
    author: author ? { steamId: String(author.steamId), name: String(author.name || author.steamId) } : null,
  };
  const list = [item, ...(await readAll()).filter((a) => alive(a, now))].slice(0, MAX);
  await redis.set(LIST_KEY, JSON.stringify(list));
  return item;
}

async function remove(id) {
  const list = await readAll();
  await redis.set(LIST_KEY, JSON.stringify(list.filter((a) => a.id !== id)));
  await redis.del([seenKey(id), clearedKey(id)]);
}

/** Для админки: все живые оповещения + сколько человек их просмотрело. */
async function listForAdmin() {
  const list = (await readAll()).filter((a) => alive(a));
  if (list.length === 0) return [];
  const multi = redis.multi();
  list.forEach((a) => multi.sCard(seenKey(a.id)));
  const counts = await multi.exec();
  return list.map((a, i) => ({ ...a, views: Number(counts[i]) || 0 }));
}

module.exports = { viewerOf, listForViewer, markSeen, markCleared, create, remove, listForAdmin, MAX_TEXT, MAX_TITLE };
