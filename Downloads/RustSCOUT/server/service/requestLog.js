// Журнал запросов для админ-панели: кто, откуда и куда стучится.
//
// Хранится в Redis и сам себя ограничивает:
//   admin:reqlog          list последних LOG_SIZE запросов (свежие слева)
//   admin:reqmin:<minute> счётчик запросов за минуту (для графика), живёт 2 часа
//
// Пишем только путь без query-строки — в query бывают токены (?token=...).
// Свои же опросы админки не логируем, чтобы не засорять журнал.

const redis = require('../redis.js');

const LOG_KEY = 'admin:reqlog';
const LOG_SIZE = 5000;
const MINUTE_TTL_SEC = 2 * 60 * 60;

function clientIp(req) {
  return String(
    req.headers['cf-connecting-ip']
    || (req.headers['x-forwarded-for'] || '').split(',')[0].trim()
    || req.ip
    || req.socket?.remoteAddress
    || 'unknown'
  );
}

// Грубое имя клиента из User-Agent — достаточно, чтобы отличить браузер от бота/скрипта.
function shortAgent(ua = '') {
  if (!ua) return 'none';
  if (/bot|crawl|spider|curl|wget|python|axios|node-fetch|postman|insomnia/i.test(ua)) {
    const m = ua.match(/(bot|crawl\w*|spider|curl|wget|python[-\w]*|axios|node-fetch|postman|insomnia)/i);
    return (m ? m[1] : 'script').toLowerCase();
  }
  const os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad/i.test(ua) ? 'iOS' : /Windows/i.test(ua) ? 'Windows'
    : /Mac OS/i.test(ua) ? 'macOS' : /Linux/i.test(ua) ? 'Linux' : '?';
  const br = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox'
    : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  return `${br} · ${os}`;
}

function requestLogMiddleware(req, res, next) {
  if (req.method === 'OPTIONS' || req.path.startsWith('/api/admin')) return next();

  const started = Date.now();
  res.on('finish', () => {
    const entry = {
      at: started,
      method: req.method,
      path: (req.originalUrl || req.url).split('?')[0].slice(0, 200),
      status: res.statusCode,
      ms: Date.now() - started,
      ip: clientIp(req),
      country: req.headers['cf-ipcountry'] || null,
      agent: shortAgent(req.headers['user-agent']),
      user: req.user ? { steamId: String(req.user.steamId), name: req.user.personaname || '' } : null,
      clientId: req.headers['x-client-id'] ? String(req.headers['x-client-id']).slice(0, 12) : null,
    };
    const minute = Math.floor(started / 60000);
    redis.multi()
      .lPush(LOG_KEY, JSON.stringify(entry))
      .lTrim(LOG_KEY, 0, LOG_SIZE - 1)
      .incr(`admin:reqmin:${minute}`)
      .expire(`admin:reqmin:${minute}`, MINUTE_TTL_SEC)
      .exec()
      .catch((err) => console.error('❌ [RequestLog]', err.message));
  });
  next();
}

async function readLog(limit = LOG_SIZE) {
  const raw = await redis.lRange(LOG_KEY, 0, Math.min(limit, LOG_SIZE) - 1);
  return raw.map((r) => { try { return JSON.parse(r); } catch { return null; } }).filter(Boolean);
}

// Запросов по минутам за последние `minutes` минут (старые слева).
async function readPerMinute(minutes = 60) {
  const now = Math.floor(Date.now() / 60000);
  const keys = Array.from({ length: minutes }, (_, i) => `admin:reqmin:${now - minutes + 1 + i}`);
  const values = await redis.mGet(keys);
  return values.map((v, i) => ({ minute: (now - minutes + 1 + i) * 60000, count: Number(v) || 0 }));
}

module.exports = { requestLogMiddleware, readLog, readPerMinute, clientIp };
