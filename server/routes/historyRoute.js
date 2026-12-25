// История поиска для вошедших через Steam — до 100 записей, одинаковая на всех
// устройствах. Хранится одним JSON на пользователя в "UserSearchHistory" (см. db.js).
// Гости хранят историю только в браузере.

const express = require('express');
const pool = require('../db.js');

const MAX_ITEMS = 100;
const MODES = new Set(['bm', 'steam', 'nick', 'clan']);
const DIGITS_RE = /^\d{1,20}$/;

const str = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, '').trim().slice(0, max) : '');
const optDigits = (v) => (v != null && DIGITS_RE.test(String(v)) ? String(v) : null);

function cleanItem(it) {
  if (!it || typeof it !== 'object' || !MODES.has(it.mode)) return null;
  const query = str(it.query, 64);
  const id = str(it.id, 64);
  if (!query || !id) return null;
  const avatar = str(it.avatar, 300);
  const searchedAt = Number(it.searchedAt);
  return {
    id,
    mode: it.mode,
    query,
    bmId: optDigits(it.bmId),
    serverId: optDigits(it.serverId),
    serverName: str(it.serverName, 120) || null,
    found: Boolean(it.found),
    playerName: str(it.playerName, 64) || null,
    avatar: avatar.startsWith('https://') ? avatar : null,
    searchedAt: Number.isFinite(searchedAt) ? searchedAt : Date.now(),
  };
}

const router = express.Router();

router.use('/history', (req, res, next) => {
  if (!req.user) return res.status(401).json({ success: false, reason: 'auth_required' });
  next();
});

router.get('/history', async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT data FROM "UserSearchHistory" WHERE "steamId" = $1', [String(req.user.steamId)]);
    res.json({ success: true, data: rows[0] ? { items: rows[0].data } : null });
  } catch (err) {
    console.error('❌ [history] GET:', err.message);
    res.status(500).json({ success: false, reason: 'internal' });
  }
});

router.put('/history', async (req, res) => {
  if (!Array.isArray(req.body?.items)) return res.status(400).json({ success: false, reason: 'bad_history' });
  const items = req.body.items.slice(0, MAX_ITEMS).map(cleanItem).filter(Boolean);
  try {
    await pool.query(
      `INSERT INTO "UserSearchHistory" ("steamId", data, "updatedAt") VALUES ($1, $2, NOW())
       ON CONFLICT ("steamId") DO UPDATE SET data = EXCLUDED.data, "updatedAt" = NOW()`,
      [String(req.user.steamId), JSON.stringify(items)]
    );
    res.json({ success: true });
  } catch (err) {
    console.error('❌ [history] PUT:', err.message);
    res.status(500).json({ success: false, reason: 'internal' });
  }
});

module.exports = router;
