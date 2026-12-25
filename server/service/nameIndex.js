const redisClient = require('../redis.js');
const { resolveServerNames} = require("./serverNames.js");

const REBUILD_INTERVAL_MS = 60 * 1000;
const MIN_QUERY_LENGTH = 3;
const MAX_RESULTS = 10;

// Поиск по клановой приписке
const CLAN_MIN_LENGTH = 2;
const CLAN_MAX_LENGTH = 8;
const CLAN_MAX_RESULTS = 100;

let index = [];

async function rebuildNameIndex() {
    const byBmId = new Map();

    for await ( const keys of redisClient.scanIterator({ MATCH: 'server:*:players', COUNT: 500})) {
        if (keys.length === 0) continue;
        const values = await redisClient.mGet(keys);

        keys.forEach((key, i) => {
            if (!values[i]) return;
            const serverId = key.split(':')[1];
            for ( const p of JSON.parse(values[i])) {
                byBmId.set(p.bmId, { bmId: p.bmId, name: p.name, nameLower: p.name.toLowerCase(), serverId});
            }
        });
    }
    index = [...byBmId.values()];
}

async function searchByName(query) {
    const q = query.trim().toLowerCase();
    if(q.length < MIN_QUERY_LENGTH) return [];
    
    const matches = [];
    for (const p of index) {
        const pos = p.nameLower.indexOf(q);
        if (pos === -1) continue;
        const rank = p.nameLower === q ? 0 : pos === 0 ? 1 : 2;
        matches.push( { ...p, rank});
    }
    matches.sort((a, b) => a.rank - b.rank || a.name.length - b.name.length);
    const top = matches.slice(0, MAX_RESULTS);
    if (top.length === 0) return [];

    const freshServerIds = await redisClient.mGet(top.map((p) => `player:${p.bmId}:server`));

    const serverIds = top.map((p, i) => freshServerIds[i] || p.serverId);
    const serverNames = await resolveServerNames(serverIds);

    return top.map((p, i) => ({
        bmId: p.bmId,
        name: p.name,
        serverId: serverIds[i],
        serverName: serverNames[serverIds[i]] ?? null,
        isOnline: Boolean(freshServerIds[i]),
    }))
}

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Все игроки, у которых в нике стоит клановая приписка tag.
 * Приписка должна быть отдельным «словом»: [TAG] Nick, TAG | Nick, Nick (TAG), TAG.Nick —
 * а не случайной частью ника (tagger не совпадёт с tag).
 * Сверху — приписки в скобках и в начале ника, это самый частый формат.
 */
async function searchByClanTag(tagInput) {
    const tag = String(tagInput || '').trim();
    if (tag.length < CLAN_MIN_LENGTH || tag.length > CLAN_MAX_LENGTH) return [];

    const t = escapeRegExp(tag);
    // Граница нужна только со стороны буквы/цифры: у приписки «Mr.» точка сама себе граница.
    const isWordChar = (ch) => /[\p{L}\p{N}]/u.test(ch);
    const before = isWordChar(tag[0]) ? '(^|[^\\p{L}\\p{N}])' : '';
    const after = isWordChar(tag[tag.length - 1]) ? '($|[^\\p{L}\\p{N}])' : '';
    const word = new RegExp(`${before}${t}${after}`, 'iu');
    const bracketed = new RegExp(`[\\[({<«|]\\s*${t}\\s*[\\])}>»|]`, 'iu');
    const leading = new RegExp(`^\\W*${t}($|[^\\p{L}\\p{N}])`, 'iu');

    const matches = [];
    for (const p of index) {
        if (!word.test(p.name)) continue;
        const rank = bracketed.test(p.name) ? 0 : leading.test(p.name) ? 1 : 2;
        matches.push({ ...p, rank });
    }
    matches.sort((a, b) => a.rank - b.rank || a.nameLower.localeCompare(b.nameLower));
    const top = matches.slice(0, CLAN_MAX_RESULTS);
    if (top.length === 0) return [];

    const freshServerIds = await redisClient.mGet(top.map((p) => `player:${p.bmId}:server`));
    const serverIds = top.map((p, i) => freshServerIds[i] || p.serverId);
    const serverNames = await resolveServerNames(serverIds);

    return top.map((p, i) => ({
        bmId: p.bmId,
        name: p.name,
        serverId: serverIds[i],
        serverName: serverNames[serverIds[i]] ?? null,
        isOnline: Boolean(freshServerIds[i]),
    }));
}

function startNameIndex() {
    const run = () => 
        rebuildNameIndex().catch((err) => 
             console.error('❌ [NameIndex] Не удалось пересобрать индекс:', err.message)
        );
    run();
    setInterval(run, REBUILD_INTERVAL_MS);
}

module.exports = {
    startNameIndex,
    searchByName,
    searchByClanTag,
    MIN_QUERY_LENGTH,
    CLAN_MIN_LENGTH,
    CLAN_MAX_LENGTH,
};