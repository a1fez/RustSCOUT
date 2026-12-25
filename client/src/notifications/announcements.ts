// Оповещения в колокольчике навбара: от администрации (сервер) + встроенные новости.
//
// Жизненный цикл: пришло → значок горит цветом оповещения → игрок открыл колокольчик
// (всё помечается прочитанным, значок гаснет) → оповещения остаются в списке, пока
// игрок сам не нажмёт «Очистить». Прочитанные и очищенные id запоминаются в
// localStorage, а у вошедшего ещё и на сервере — тогда это действует на всех устройствах.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { NotifEvent, NotifType } from './notification';
import { getClientId } from '../clientId';

const SEEN_KEY = 'rustscout:seenAnnouncements';
const CLEARED_KEY = 'rustscout:clearedAnnouncements';
const ID_LIMIT = 300;
const POLL_MS = 2 * 60_000;

interface Announcement {
  id: string;
  kind: 'info' | 'update' | 'alert';
  color?: string;
  title: string;
  message: string;
  createdAt: number;
  seen: boolean;
}

/** Встроенная новость (без сервера). */
export interface LocalNews {
  id: string;
  title: string;
  message: string;
  createdAt: number;
}

function loadIds(key: string): Set<string> {
  try {
    const arr = JSON.parse(localStorage.getItem(key) || '[]');
    return new Set(Array.isArray(arr) ? arr.map(String) : []);
  } catch {
    return new Set();
  }
}

function addIds(key: string, ids: string[]) {
  const set = loadIds(key);
  ids.forEach((id) => set.add(id));
  try {
    localStorage.setItem(key, JSON.stringify([...set].slice(-ID_LIMIT)));
  } catch { /* ignore */ }
}

const KIND_TO_TYPE: Record<Announcement['kind'], NotifType> = { info: 'info', update: 'update', alert: 'alert' };

const toEvent = (
  a: { id: string; title: string; message: string; createdAt: number; color?: string },
  type: NotifType,
  read: boolean,
): NotifEvent => ({
  id: a.id,
  type,
  color: a.color,
  steamId: '',
  player: a.title,
  message: a.message,
  serverFrom: null,
  serverTo: null,
  timestamp: a.createdAt,
  read,
});

export interface AnnouncementsApi {
  items: NotifEvent[];
  /** Колокольчик открыт — всё видимое помечаем прочитанным (значок гаснет). */
  markAllRead: () => void;
  /** Кнопка «Очистить» — единственный способ убрать оповещения из списка. */
  clear: () => void;
}

export function useAnnouncements(localNews: LocalNews[], userKey: string | null, authLoading: boolean): AnnouncementsApi {
  const [items, setItems] = useState<NotifEvent[]>(() => {
    const seen = loadIds(SEEN_KEY);
    const cleared = loadIds(CLEARED_KEY);
    return localNews.filter((n) => !cleared.has(n.id)).map((n) => toEvent(n, 'update', seen.has(n.id)));
  });
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const post = useCallback((path: 'seen' | 'clear', ids: string[]) => {
    const serverIds = ids.filter((id) => !localNews.some((n) => n.id === id));
    if (serverIds.length === 0) return;
    fetch(`/api/announcements/${path}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-Client-Id': getClientId() },
      body: JSON.stringify({ ids: serverIds }),
    }).catch(() => {});
  }, [localNews]);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/announcements', {
        credentials: 'include',
        headers: { 'X-Client-Id': getClientId() },
      });
      const json = await res.json();
      if (!res.ok || !json.success || !Array.isArray(json.data)) return;
      const seen = loadIds(SEEN_KEY);
      const cleared = loadIds(CLEARED_KEY);
      const remote = (json.data as Announcement[])
        .filter((a) => !cleared.has(a.id))
        .map((a) => toEvent(a, KIND_TO_TYPE[a.kind] ?? 'info', a.seen || seen.has(a.id)));
      const remoteIds = new Set(remote.map((r) => r.id));
      setItems((prev) => {
        const local = prev.filter((p) => localNews.some((n) => n.id === p.id));
        // Прочитанность, отмеченная в этой вкладке, важнее ответа сервера
        const readHere = new Set(prev.filter((p) => p.read).map((p) => p.id));
        const merged = [...remote.map((r) => (readHere.has(r.id) ? { ...r, read: true } : r)), ...local.filter((l) => !remoteIds.has(l.id))];
        return merged.sort((a, b) => b.timestamp - a.timestamp);
      });
    } catch { /* сервер недоступен — покажем в следующий раз */ }
  }, [localNews]);

  // Первая загрузка — когда известно, вошёл ли пользователь; потом раз в 2 минуты.
  // Удалённые админом или истёкшие оповещения при этом тоже исчезают.
  useEffect(() => {
    if (authLoading) return;
    load();
    const id = window.setInterval(() => { if (document.visibilityState === 'visible') load(); }, POLL_MS);
    return () => clearInterval(id);
  }, [load, authLoading, userKey]);

  const markAllRead = useCallback(() => {
    const unread = itemsRef.current.filter((n) => !n.read).map((n) => n.id);
    if (unread.length === 0) return;
    addIds(SEEN_KEY, unread);
    post('seen', unread);
    setItems((prev) => prev.map((n) => (n.read ? n : { ...n, read: true })));
  }, [post]);

  const clear = useCallback(() => {
    const ids = itemsRef.current.map((n) => n.id);
    if (ids.length === 0) return;
    addIds(SEEN_KEY, ids);
    addIds(CLEARED_KEY, ids);
    post('clear', ids);
    setItems([]);
  }, [post]);

  return { items, markAllRead, clear };
}
