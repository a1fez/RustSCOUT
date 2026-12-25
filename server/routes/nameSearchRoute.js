const express = require('express');
const {
  searchByName,
  searchByClanTag,
  MIN_QUERY_LENGTH,
  CLAN_MIN_LENGTH,
  CLAN_MAX_LENGTH,
} = require('../service/nameIndex.js');

const router = express.Router();

router.get('/players/search', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < MIN_QUERY_LENGTH || q.length > 64) {
    return res.status(400).json({ success: false, error: 'bad_query' });
  }

  try {
    const data = await searchByName(q);
    return res.json({ success: true, data });
  } catch (err) {
    console.error('❌ Ошибка роута /api/players/search:', err.message);
    return res.status(500).json({ success: false, error: 'search_failed' });
  }
});

// Все игроки онлайна с клановой припиской: /api/players/clan?tag=ABC
router.get('/players/clan', async (req, res) => {
  const tag = String(req.query.tag || '').trim();
  if (tag.length < CLAN_MIN_LENGTH || tag.length > CLAN_MAX_LENGTH) {
    return res.status(400).json({ success: false, reason: 'bad_tag' });
  }

  try {
    const data = await searchByClanTag(tag);
    return res.json({ success: true, data });
  } catch (err) {
    console.error('❌ Ошибка роута /api/players/clan:', err.message);
    return res.status(500).json({ success: false, reason: 'search_failed' });
  }
});

module.exports = router;
