// Публичная часть оповещений: список для колокольчика, «прочитано» и «очищено».
// Отправка и удаление — в adminRoutes.js.

const express = require('express');
const ann = require('../service/announcements.js');

const router = express.Router();

router.get('/announcements', async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, data: await ann.listForViewer(ann.viewerOf(req)) });
  } catch (err) {
    console.error('❌ [announcements] GET:', err.message);
    res.status(500).json({ success: false, reason: 'internal' });
  }
});

router.post('/announcements/seen', async (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String) : [];
  try {
    await ann.markSeen(ann.viewerOf(req), ids);
    res.json({ success: true });
  } catch (err) {
    console.error('❌ [announcements] seen:', err.message);
    res.status(500).json({ success: false, reason: 'internal' });
  }
});

// Кнопка «Очистить» в колокольчике — оповещение больше не показывается этому игроку
router.post('/announcements/clear', async (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String) : [];
  try {
    await ann.markCleared(ann.viewerOf(req), ids);
    res.json({ success: true });
  } catch (err) {
    console.error('❌ [announcements] clear:', err.message);
    res.status(500).json({ success: false, reason: 'internal' });
  }
});

module.exports = router;
