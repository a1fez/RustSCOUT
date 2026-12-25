// Админ-панель: журнал запросов, сводка и активные комнаты.
// Доступ — только у пользователей с role = 'admin' в таблице "User"
// или со SteamID из ADMIN_STEAM_IDS в .env (через запятую).

const express = require('express');
const { readLog, readPerMinute } = require('../service/requestLog.js');
const rooms = require('../service/sessionRooms.js');
const ann = require('../service/announcements.js');

function adminIds() {
  return String(process.env.ADMIN_STEAM_IDS || '').split(',').map((s) => s.trim()).filter(Boolean);
}

function isAdmin(user) {
  if (!user) return false;
  return user.role === 'admin' || adminIds().includes(String(user.steamId));
}

// Топ-N по ключу из записей журнала.
function top(entries, keyFn, n = 10) {
  const map = new Map();
  for (const e of entries) {
    const k = keyFn(e);
    if (!k) continue;
    const cur = map.get(k) || { key: k, count: 0, last: 0, errors: 0 };
    cur.count++;
    cur.last = Math.max(cur.last, e.at);
    if (e.status >= 400) cur.errors++;
    map.set(k, cur);
  }
  return [...map.values()].sort((a, b) => b.count - a.count).slice(0, n);
}

// /api/player/76561198.. -> /api/player/:id — чтобы роуты группировались.
const routeOf = (path) => path
  .replace(/\/\d{3,}(?=\/|$)/g, '/:id')
  .replace(/\/[0-9a-f-]{36}(?=\/|$)/g, '/:uuid')
  .replace(/\/rooms\/peek\/[^/]+/, '/rooms/peek/:code')
  .replace(/\/rooms\/players\/(?!batch)[^/]+$/, '/rooms/players/:key');

const router = express.Router();

router.use('/admin', (req, res, next) => {
  if (!isAdmin(req.user)) return res.status(req.user ? 403 : 401).json({ success: false, reason: 'forbidden' });
  res.set('Cache-Control', 'no-store');
  next();
});

router.get('/admin/overview', async (_req, res) => {
  try {
    const [log, perMinute, roomList] = await Promise.all([readLog(), readPerMinute(60), rooms.listRooms()]);
    const now = Date.now();
    const lastHour = log.filter((e) => now - e.at < 60 * 60 * 1000);
    const last5 = log.filter((e) => now - e.at < 5 * 60 * 1000);

    res.json({
      success: true,
      data: {
        requests5m: last5.length,
        requests1h: lastHour.length,
        errors1h: lastHour.filter((e) => e.status >= 400).length,
        rateLimited1h: lastHour.filter((e) => e.status === 429).length,
        uniqueIps1h: new Set(lastHour.map((e) => e.ip)).size,
        users1h: new Set(lastHour.filter((e) => e.user).map((e) => e.user.steamId)).size,
        avgMs1h: lastHour.length ? Math.round(lastHour.reduce((s, e) => s + e.ms, 0) / lastHour.length) : 0,
        perMinute,
        topIps: top(lastHour, (e) => e.ip).map((t) => {
          const sample = lastHour.find((e) => e.ip === t.key);
          return { ...t, country: sample?.country || null, user: sample?.user || null, agent: sample?.agent || null };
        }),
        topUsers: top(lastHour, (e) => e.user && e.user.steamId).map((t) => ({
          ...t,
          name: lastHour.find((e) => e.user?.steamId === t.key)?.user?.name || t.key,
        })),
        topRoutes: top(lastHour, (e) => `${e.method} ${routeOf(e.path)}`, 12),
        countries: top(lastHour, (e) => e.country || '??', 12),
        rooms: {
          active: roomList.length,
          members: roomList.reduce((s, r) => s + r.members.length, 0),
          present: roomList.reduce((s, r) => s + r.members.filter((m) => m.present).length, 0),
          players: roomList.reduce((s, r) => s + r.players, 0),
        },
        logSize: log.length,
        oldestAt: log.length ? log[log.length - 1].at : null,
      },
    });
  } catch (err) {
    console.error('❌ [admin] overview:', err.message);
    res.status(500).json({ success: false, reason: 'internal' });
  }
});

// Журнал с фильтрами: ?q=текст (путь/IP/ник/SteamID/страна) &status=4xx|5xx|2xx &user=1 &limit=
router.get('/admin/requests', async (req, res) => {
  try {
    const limit = Math.min(Number(req.query.limit) || 300, 1000);
    const q = String(req.query.q || '').trim().toLowerCase();
    const status = String(req.query.status || '');
    const onlyUsers = req.query.user === '1';

    let log = await readLog();
    if (q) {
      log = log.filter((e) =>
        e.path.toLowerCase().includes(q)
        || e.ip.toLowerCase().includes(q)
        || (e.country || '').toLowerCase() === q
        || (e.user && (e.user.name.toLowerCase().includes(q) || e.user.steamId.includes(q)))
      );
    }
    if (/^[245]xx$/.test(status)) log = log.filter((e) => String(e.status)[0] === status[0]);
    if (onlyUsers) log = log.filter((e) => e.user);

    res.json({ success: true, data: { total: log.length, items: log.slice(0, limit) } });
  } catch (err) {
    console.error('❌ [admin] requests:', err.message);
    res.status(500).json({ success: false, reason: 'internal' });
  }
});

router.get('/admin/rooms', async (_req, res) => {
  try {
    res.json({ success: true, data: await rooms.listRooms() });
  } catch (err) {
    console.error('❌ [admin] rooms:', err.message);
    res.status(500).json({ success: false, reason: 'internal' });
  }
});

router.post('/admin/rooms/:id/close', async (req, res) => {
  try {
    await rooms.adminCloseRoom(req.params.id);
    res.json({ success: true });
  } catch (err) {
    if (err instanceof rooms.RoomError) return res.status(err.status).json({ success: false, reason: err.reason });
    res.status(500).json({ success: false, reason: 'internal' });
  }
});

// ─── Оповещения для игроков ───
router.get('/admin/announcements', async (_req, res) => {
  try {
    res.json({ success: true, data: await ann.listForAdmin() });
  } catch (err) {
    console.error('❌ [admin] announcements:', err.message);
    res.status(500).json({ success: false, reason: 'internal' });
  }
});

router.post('/admin/announcements', async (req, res) => {
  try {
    const item = await ann.create(req.body || {}, req.user);
    res.json({ success: true, data: item });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ success: false, reason: err.message });
    console.error('❌ [admin] announce create:', err.message);
    res.status(500).json({ success: false, reason: 'internal' });
  }
});

router.delete('/admin/announcements/:id', async (req, res) => {
  try {
    await ann.remove(String(req.params.id));
    res.json({ success: true });
  } catch (err) {
    console.error('❌ [admin] announce delete:', err.message);
    res.status(500).json({ success: false, reason: 'internal' });
  }
});

module.exports = { router, isAdmin };
