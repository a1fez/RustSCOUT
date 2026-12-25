// Роуты комнат «Сессии». Все, кроме peek, требуют входа через Steam.
// Логика и модель доступа описаны в service/sessionRooms.js.

const express = require('express');
const rooms = require('../service/sessionRooms.js');
const { searchRateLimit } = require('../service/searchRateLimit.js');
const { resolvePlayerOnServer, resolvePlayerByBmId } = require('../service/playerReq.js');

function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ success: false, reason: 'auth_required' });
  next();
}

// Обёртка: RoomError -> статус + reason, остальное -> 500.
const handle = (fn) => async (req, res) => {
  try {
    const data = await fn(req, res);
    if (!res.headersSent) res.json({ success: true, data: data ?? null });
  } catch (err) {
    if (err instanceof rooms.RoomError) {
      return res.status(err.status).json({ success: false, reason: err.reason });
    }
    console.error('❌ [rooms]', err.message);
    res.status(500).json({ success: false, reason: 'internal' });
  }
};

module.exports = (redisClient) => {
  const router = express.Router();

  // Перебор кодов: не больше 10 попыток входа/просмотра в минуту с одного IP.
  const joinLimit = searchRateLimit(redisClient, { name: 'roomjoin', limit: 10 });

  // Что за комната по коду — для экрана приглашения. Без входа, но с лимитом.
  router.get('/rooms/peek/:code', joinLimit, handle((req) => rooms.peekRoom(req.params.code)));

  router.use('/rooms', requireAuth);

  router.get('/rooms/current', handle(async (req) => {
    const id = await rooms.getUserRoomId(req.user.steamId);
    if (!id) return null;
    try {
      return await rooms.getState(req.user);
    } catch (err) {
      if (err instanceof rooms.RoomError && err.status === 404) return null;
      throw err;
    }
  }));

  router.post('/rooms', handle(async (req) => {
    await rooms.createRoom(req.user, req.body?.name);
    return rooms.getState(req.user);
  }));

  router.post('/rooms/join', joinLimit, handle(async (req) => {
    await rooms.joinRoom(req.user, req.body?.code);
    return rooms.getState(req.user);
  }));

  router.post('/rooms/leave', handle((req) => rooms.leaveRoom(req.user)));

  router.post('/rooms/lock', handle(async (req) => {
    await rooms.setLocked(req.user, req.body?.locked);
    return rooms.getState(req.user);
  }));

  router.post('/rooms/rotate', handle(async (req) => {
    await rooms.rotateCode(req.user);
    return rooms.getState(req.user);
  }));

  router.post('/rooms/kick', handle(async (req) => {
    await rooms.kickMember(req.user, req.body?.steamId);
    return rooms.getState(req.user);
  }));

  // Добавить игрока в общий список. Данные игрока сервер находит сам (тем же
  // путём, что и обычный поиск) — фронту не доверяем, что он прислал.
  router.post('/rooms/players', searchRateLimit(redisClient), handle(async (req, res) => {
    const { bmId, steamId, server } = req.body || {};

    // Сначала дешёвая проверка членства — чтобы не дёргать поиск зря.
    if (!(await rooms.getUserRoomId(req.user.steamId))) throw new rooms.RoomError('not_in_room', 404);

    let result;
    if (bmId) {
      if (!/^\d{1,18}$/.test(String(bmId))) throw new rooms.RoomError('bm_player_not_found', 400);
      result = await resolvePlayerByBmId(String(bmId), redisClient);
    } else if (steamId) {
      result = await resolvePlayerOnServer(String(steamId), server, redisClient);
    } else {
      throw new rooms.RoomError('invalid_target');
    }

    if (!result?.matched) {
      res.status(404).json({ success: false, reason: result?.reason || 'generic' });
      return;
    }

    await rooms.addPlayer(req.user, result);
    return rooms.getState(req.user);
  }));

  // Пакетное добавление по BM ID — поиск по клановой приписке внутри комнаты.
  router.post('/rooms/players/batch', searchRateLimit(redisClient, { name: 'batch', limit: 4 }), handle(async (req) => {
    if (!(await rooms.getUserRoomId(req.user.steamId))) throw new rooms.RoomError('not_in_room', 404);

    const ids = Array.isArray(req.body?.bmIds) ? req.body.bmIds.map(String) : [];
    const unique = [...new Set(ids)].filter((id) => /^\d{1,18}$/.test(id)).slice(0, rooms.MAX_PLAYERS);
    if (unique.length === 0) throw new rooms.RoomError('invalid_target');

    const resolved = await Promise.all(unique.map((bmId) =>
      resolvePlayerByBmId(bmId, redisClient).catch(() => ({ matched: false }))
    ));
    const found = resolved.filter((r) => r?.matched);
    const result = await rooms.addPlayersBatch(req.user, found);
    const state = await rooms.getState(req.user);
    return { ...state, batch: { ...result, notFound: unique.length - found.length } };
  }));

  router.delete('/rooms/players/:key', handle(async (req) => {
    await rooms.removePlayer(req.user, req.params.key);
    return rooms.getState(req.user);
  }));

  router.get('/rooms/state', handle((req) => rooms.getState(req.user)));

  return router;
};
