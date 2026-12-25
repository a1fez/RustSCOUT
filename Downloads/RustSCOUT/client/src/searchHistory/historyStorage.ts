import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { SearchHistoryItem } from './searchHistory';

const HISTORY_STORAGE_KEY = 'rustscout:searchHistory';

// Полная история — до 100 записей (видна в профиле). На главной показываем последние несколько.
export const HISTORY_LIMIT = 100;

const sameSearch = (a: SearchHistoryItem, b: SearchHistoryItem) => a.mode === b.mode && a.query === b.query;

export function addToHistory(list: SearchHistoryItem[], item: SearchHistoryItem): SearchHistoryItem[] {
  return [item, ...list.filter((old) => !sameSearch(old, item))].slice(0, HISTORY_LIMIT);
}

/** Слить две истории: свежие первыми, без повторов одного и того же поиска. */
function mergeHistory(a: SearchHistoryItem[], b: SearchHistoryItem[]): SearchHistoryItem[] {
  const out: SearchHistoryItem[] = [];
  for (const item of [...a, ...b].sort((x, y) => y.searchedAt - x.searchedAt)) {
    if (!out.some((o) => sameSearch(o, item))) out.push(item);
    if (out.length >= HISTORY_LIMIT) break;
  }
  return out;
}

export function loadHistory(): SearchHistoryItem[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(HISTORY_STORAGE_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveHistory(list: SearchHistoryItem[]): void {
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // не сохранилось, не страшно
  }
}

async function putRemote(items: SearchHistoryItem[]) {
  const res = await fetch('/api/history', {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items }),
  });
  if (!res.ok) throw new Error(String(res.status));
}

/**
 * История поиска. Гость — localStorage этого браузера. Вошедший через Steam — аккаунт:
 * при входе локальная история сливается с серверной, дальше изменения уходят на сервер.
 */
export function useSearchHistory(
  steamId: string | null,
  authLoading: boolean,
): [SearchHistoryItem[], Dispatch<SetStateAction<SearchHistoryItem[]>>] {
  const [history, setHistory] = useState<SearchHistoryItem[]>(loadHistory);
  const readyRef = useRef(false);
  const skipSaveRef = useRef(false);
  const historyRef = useRef(history);
  historyRef.current = history;

  useEffect(() => {
    if (authLoading) return;
    readyRef.current = false;
    if (!steamId) {
      setHistory(loadHistory());
      return;
    }
    let cancelled = false;
    fetch('/api/history', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(async (json) => {
        if (cancelled) return;
        const remote: SearchHistoryItem[] = Array.isArray(json?.data?.items) ? json.data.items : [];
        const local = loadHistory();
        const merged = mergeHistory(remote, local.length ? local : historyRef.current);
        skipSaveRef.current = true;
        setHistory(merged);
        if (local.length > 0) {
          await putRemote(merged).catch(() => {});
          try { localStorage.removeItem(HISTORY_STORAGE_KEY); } catch { /* ignore */ }
        }
        readyRef.current = true;
      })
      .catch(() => { /* сервер недоступен — история проживёт в памяти до перезагрузки */ });
    return () => { cancelled = true; };
  }, [steamId, authLoading]);

  useEffect(() => {
    if (!steamId) {
      if (!authLoading) saveHistory(history);
      return;
    }
    if (!readyRef.current) return;
    if (skipSaveRef.current) {
      skipSaveRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => { putRemote(history).catch(() => {}); }, 800);
    return () => clearTimeout(timer);
  }, [history, steamId, authLoading]);

  return [history, setHistory];
}
