// Папки — именованные группы игроков (клан, друзья, соседи по базе...).
// Гость: папки в localStorage этого браузера. Вошёл через Steam: папки на сервере
// (GET/PUT /api/groups) и одинаковые на всех устройствах. При первом входе
// локальные папки переносятся на сервер, если там ещё пусто.
// В отличие от карточек, папки переживают перезагрузку страницы: хранятся в
// localStorage вместе с минимальными данными игрока, чтобы потом одной кнопкой
// снова загрузить всю группу в карточки.

import { useCallback, useEffect, useRef, useState } from 'react';
import { cardKey, type PlayerData } from '../cardContainer/player';

const STORAGE_KEY = 'rustscout:groups';
export const MAX_GROUPS = 12;
export const MAX_GROUP_MEMBERS = 50;

// Спокойные цвета-метки, хорошо видны на тёмном фоне.
export const GROUP_COLORS = ['#3fcf73', '#38bdf8', '#f59e0b', '#a78bfa', '#f472b6', '#f87171'] as const;

export interface GroupMember {
  key: string;            // cardKey игрока: steamId или "bm:<bmId>"
  bmId: string | null;
  steamId: string | null;
  name: string;
  avatar: string;
}

export interface PlayerGroup {
  id: string;
  name: string;
  color: string;
  members: GroupMember[];
  createdAt: number;
}

export function memberFromPlayer(p: PlayerData): GroupMember {
  return {
    key: cardKey(p),
    bmId: p.bmId ?? null,
    steamId: p.steamId ?? null,
    name: p.steam?.personaname || p.bmName || `BM ${p.bmId ?? ''}`,
    avatar: p.steam?.avatarfull || '',
  };
}

// Тот же ли это игрок: карточка могла прийти по BM, а участник папки — по Steam, и наоборот.
export function isSamePlayer(m: GroupMember, p: PlayerData): boolean {
  return m.key === cardKey(p)
    || Boolean(m.bmId && p.bmId && m.bmId === String(p.bmId))
    || Boolean(m.steamId && p.steamId && m.steamId === p.steamId);
}

export function groupHas(g: PlayerGroup, p: PlayerData): boolean {
  return g.members.some((m) => isSamePlayer(m, p));
}

function load(): PlayerGroup[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((g) => g && g.id && Array.isArray(g.members)) : [];
  } catch {
    return [];
  }
}

function newId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }
}

// local — только этот браузер; остальное — состояние синхронизации с сервером.
export type GroupsSync = 'local' | 'loading' | 'synced' | 'saving' | 'error';

async function putRemote(groups: PlayerGroup[]): Promise<void> {
  const res = await fetch('/api/groups', {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ groups }),
  });
  if (!res.ok) throw new Error(String(res.status));
}

export interface GroupsApi {
  groups: PlayerGroup[];
  sync: GroupsSync;
  createGroup: (name: string, members?: GroupMember[]) => PlayerGroup | null;
  renameGroup: (id: string, name: string) => void;
  recolorGroup: (id: string, color: string) => void;
  deleteGroup: (id: string) => void;
  addMembers: (id: string, members: GroupMember[]) => void;
  removeMember: (id: string, key: string) => void;
  togglePlayer: (id: string, player: PlayerData) => void;
  groupsOf: (player: PlayerData) => PlayerGroup[];
}

export function useGroups(steamId: string | null, authLoading: boolean): GroupsApi {
  const [groups, setGroups] = useState<PlayerGroup[]>(load);
  const [sync, setSync] = useState<GroupsSync>('local');
  const readyRef = useRef(false);     // серверная версия получена — изменения можно сохранять
  const skipSaveRef = useRef(false);  // не отправлять обратно то, что только что пришло с сервера
  const groupsRef = useRef(groups);
  groupsRef.current = groups;

  // Вход / выход: подтягиваем папки аккаунта или возвращаемся к локальным.
  useEffect(() => {
    if (authLoading) return;
    readyRef.current = false;
    if (!steamId) {
      setGroups(load());
      setSync('local');
      return;
    }
    let cancelled = false;
    setSync('loading');
    fetch('/api/groups', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(async (json) => {
        if (cancelled) return;
        const remote = json?.data?.groups;
        if (Array.isArray(remote) && remote.length > 0) {
          skipSaveRef.current = true;
          setGroups(remote as PlayerGroup[]);
        } else if (groupsRef.current.length > 0) {
          // На сервере пусто — переносим локальные папки в аккаунт.
          await putRemote(groupsRef.current);
          try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
        }
        readyRef.current = true;
        setSync('synced');
      })
      .catch(() => { if (!cancelled) setSync('error'); });
    return () => { cancelled = true; };
  }, [steamId, authLoading]);

  // Сохранение: гость — в localStorage, аккаунт — на сервер с задержкой.
  useEffect(() => {
    if (!steamId) {
      if (authLoading) return;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(groups));
      } catch {
        /* приватный режим — папки проживут до перезагрузки */
      }
      return;
    }
    if (!readyRef.current) return;
    if (skipSaveRef.current) {
      skipSaveRef.current = false;
      return;
    }
    setSync('saving');
    const timer = window.setTimeout(() => {
      putRemote(groups).then(() => setSync('synced')).catch(() => setSync('error'));
    }, 700);
    return () => clearTimeout(timer);
  }, [groups, steamId, authLoading]);

  const createGroup = useCallback((name: string, members: GroupMember[] = []) => {
    const clean = name.trim().slice(0, 32);
    if (!clean || groups.length >= MAX_GROUPS) return null;
    const created: PlayerGroup = {
      id: newId(),
      name: clean,
      color: GROUP_COLORS[groups.length % GROUP_COLORS.length],
      members: dedupe(members).slice(0, MAX_GROUP_MEMBERS),
      createdAt: Date.now(),
    };
    setGroups((prev) => (prev.length >= MAX_GROUPS ? prev : [...prev, created]));
    return created;
  }, [groups.length]);

  const update = useCallback((id: string, fn: (g: PlayerGroup) => PlayerGroup) => {
    setGroups((prev) => prev.map((g) => (g.id === id ? fn(g) : g)));
  }, []);

  const renameGroup = useCallback((id: string, name: string) => {
    const clean = name.trim().slice(0, 32);
    if (clean) update(id, (g) => ({ ...g, name: clean }));
  }, [update]);

  const recolorGroup = useCallback((id: string, color: string) => update(id, (g) => ({ ...g, color })), [update]);

  const deleteGroup = useCallback((id: string) => setGroups((prev) => prev.filter((g) => g.id !== id)), []);

  const addMembers = useCallback((id: string, members: GroupMember[]) => {
    update(id, (g) => ({ ...g, members: upsert(g.members, members).slice(0, MAX_GROUP_MEMBERS) }));
  }, [update]);

  const removeMember = useCallback((id: string, key: string) => {
    update(id, (g) => ({ ...g, members: g.members.filter((m) => m.key !== key) }));
  }, [update]);

  const togglePlayer = useCallback((id: string, player: PlayerData) => {
    update(id, (g) =>
      groupHas(g, player)
        ? { ...g, members: g.members.filter((m) => !isSamePlayer(m, player)) }
        : { ...g, members: dedupe([...g.members, memberFromPlayer(player)]).slice(0, MAX_GROUP_MEMBERS) }
    );
  }, [update]);

  const groupsOf = useCallback((player: PlayerData) => groups.filter((g) => groupHas(g, player)), [groups]);

  return { groups, sync, createGroup, renameGroup, recolorGroup, deleteGroup, addMembers, removeMember, togglePlayer, groupsOf };
}

// Добавить участников; уже существующих (по любому из id) — обновить свежими данными на месте.
function upsert(current: GroupMember[], incoming: GroupMember[]): GroupMember[] {
  const ids = (m: GroupMember) => [m.key, m.bmId && `bm:${m.bmId}`, m.steamId].filter(Boolean) as string[];
  const out = [...current];
  for (const m of dedupe(incoming)) {
    const mine = new Set(ids(m));
    const idx = out.findIndex((o) => ids(o).some((id) => mine.has(id)));
    if (idx === -1) out.push(m);
    else out[idx] = { ...out[idx], ...m, avatar: m.avatar || out[idx].avatar };
  }
  return out;
}

// Один и тот же игрок мог прийти как "bm:123" и позже как steamId — сводим по обоим ключам.
function dedupe(list: GroupMember[]): GroupMember[] {
  const seen = new Set<string>();
  const out: GroupMember[] = [];
  for (const m of list) {
    const ids = [m.key, m.bmId && `bm:${m.bmId}`, m.steamId].filter(Boolean) as string[];
    if (ids.some((id) => seen.has(id))) continue;
    ids.forEach((id) => seen.add(id));
    out.push(m);
  }
  return out;
}
