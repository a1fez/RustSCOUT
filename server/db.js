const { Pool } = require('pg');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

// Автоматически создаем таблицу Server при старте, если ее нет
async function initDB() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS "Server" (
        id VARCHAR(255) PRIMARY KEY,
        name TEXT NOT NULL,
        players INTEGER DEFAULT 0,
        "maxPlayers" INTEGER DEFAULT 0,
        status VARCHAR(50) DEFAULT 'online',
        "updatedAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      );
    `);
    console.log('✅ [PostgreSQL] Таблица "Server" готова');

    // Подтверждённые связки Steam <-> BattleMetrics (см. service/verifiedPlayers.js)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS "VerifiedPlayer" (
        "steamId" VARCHAR(32) PRIMARY KEY,
        "bmId" VARCHAR(32) NOT NULL,
        personaname TEXT,
        "updatedAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS "User" (
        "steamId" VARCHAR(32) UNIQUE NOT NULL,
        "userId" SERIAL PRIMARY KEY,
        personaname TEXT,
        "avatarLink" TEXT,
        "createdAt" TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
        "lastActive" TIMESTAMPTZ NULL,
        "role" VARCHAR(10) DEFAULT 'user'

      );  
    `);
    console.log('✅ [PostgreSQL] Таблицa User готовa')

    // Папки игроков пользователя (синхронизация между устройствами, см. routes/groupsRoute.js)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS "UserGroups" (
        "steamId" VARCHAR(32) PRIMARY KEY,
        data JSONB NOT NULL DEFAULT '[]'::jsonb,
        "updatedAt" TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    // История поиска пользователя, до 100 записей (см. routes/historyRoute.js)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS "UserSearchHistory" (
        "steamId" VARCHAR(32) PRIMARY KEY,
        data JSONB NOT NULL DEFAULT '[]'::jsonb,
        "updatedAt" TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    // Игровое время по часам (см. service/activityRecorder.js).
    // Одна строка = один игрок за одни сутки (UTC), minutes[1..24] — минуты в каждом часу.
    await pool.query(`
      CREATE TABLE IF NOT EXISTS "PlayerActivity" (
        "bmId" BIGINT NOT NULL,
        day DATE NOT NULL,
        minutes SMALLINT[] NOT NULL DEFAULT array_fill(0::smallint, ARRAY[24]),
        PRIMARY KEY ("bmId", day)
      );
    `);
    // Для ежедневной очистки строк старше 90 дней
    await pool.query('CREATE INDEX IF NOT EXISTS "PlayerActivity_day_idx" ON "PlayerActivity" (day);');

    await pool.query('CREATE INDEX IF NOT EXISTS "VerifiedPlayer_bmId_idx" ON "VerifiedPlayer" ("bmId");');
    console.log('✅ [PostgreSQL] Таблицы готовы');
  } catch (err) {
    console.error('❌ [PostgreSQL] Ошибка инициализации таблицы:', err.message);
  }
}

initDB();

module.exports = pool;