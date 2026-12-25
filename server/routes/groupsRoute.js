// Папки игроков для вошедших через Steam — синхронизация между устройствами.
// Хранится одним JSON на пользователя в таблице "UserGroups" (см. db.js).
// Данные приходят от клиента, поэтому всё жёстко чистим и ограничиваем.

const express = require('express');
const pool = require('../db.js');

const MAX_GROUPS = 12;
const MAX_MEMBERS = 50;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const DIGITS_RE = /^\d{1,20}$/;

const str = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, '').trim().slice(0, max) : '');

function cleanMember(m) {
  if (!m || typeof m !== 'object') return null;
  const bmId = m.bmId != null && DIGITS_RE.test(String(m.bmId)) ? String(m.bmId) : null;
  const steamId = m.steamId != null && DIGITS_RE.test(String(m.steamId)) ? String(m.steamId) : null;
  if (!bmId && !steamId) return null;
  const avatar = str(m.avatar, 300);
  return {
    key: steamId || `bm:${bmId}`,
    bmId,
    steamId,
    name: str(m.name, 64) || (bmId ? `BM ${bmId}` : steamId),
    avatar: avatar.startsWith('https://') ? avatar : '',
  };
}

function cleanGroups(input) {
  if (!Array.isArray(input)) return null;
  const out = [];
  for (const g of input.slice(0, MAX_GROUPS)) {
    if (!g || typeof g !== 'object') continue;
    const name = str(g.name, 32);
    const id = str(g.id, 64);
    if (!name || !id) continue;
    const members = (Array.isArray(g.members) ? g.members : []).map(cleanMember).filter(Boolean).slice(0, MAX_MEMBERS);
    out.push({
      id,
      name,
      color: COLOR_RE.test(String(g.color)) ? g.color : '#3fcf73',
      members,
      createdAt: Number.isFinite(Number(g.createdAt)) ? Number(g.createdAt) : Date.now(),
    });
  }
  return out;
}

const router = express.Router();

router.use('/groups', (req, res, next) => {
  if (!req.user) return res.status(401).json({ success: false, reason: 'auth_required' });
  next();
});

router.get('/groups', async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT data, "updatedAt" FROM "UserGroups" WHERE "steamId" = $1', [String(req.user.steamId)]);
    res.json({ success: true, data: rows[0] ? { groups: rows[0].data, updatedAt: rows[0].updatedAt } : null });
  } catch (err) {
    console.error('❌ [groups] GET:', err.message);
    res.status(500).json({ success: false, reason: 'internal' });
  }
});

router.put('/groups', async (req, res) => {
  const groups = cleanGroups(req.body?.groups);
  if (!groups) return res.status(400).json({ success: false, reason: 'bad_groups' });
  try {
    await pool.query(
      `INSERT INTO "UserGroups" ("steamId", data, "updatedAt") VALUES ($1, $2, NOW())
       ON CONFLICT ("steamId") DO UPDATE SET data = EXCLUDED.data, "updatedAt" = NOW()`,
      [String(req.user.steamId), JSON.stringify(groups)]
    );
    res.json({ success: true, data: { groups } });
  } catch (err) {
    console.error('❌ [groups] PUT:', err.message);
    res.status(500).json({ success: false, reason: 'internal' });
  }
});

module.exports = router;
