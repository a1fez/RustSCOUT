import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Navbar from "./navbar/navbar";
import CardContainer, { MAX_CARDS } from "./cardContainer/cardContainer";
import { useGroups } from "./groups/groups";
import { AdminPage } from "./pages/admin/adminPage";
import Search from "./search/search";
import './main.css';
import { Roadmap } from "./pages/roadmap/roadmap";
import { cardKey, type PlayerData } from "./cardContainer/player";
import { MainPage } from "./pages/main/mainPage";
import { UserProfile } from "./pages/userProfile/userProfile";
import { DocsPage } from "./pages/docs/docsPage";
import { SessionPage, PENDING_ROOM_KEY } from "./pages/session/sessionPage";
import type { NotifEvent, NotifInput } from "./notifications/notification";
import { makeNotifId, SOUND_TYPES } from "./notifications/notification";
import { primeAudio, playAlert } from "./sound/alert";
import { ContactsSection } from "./contacts/contactsSection";
import { SearchHistory, type SearchHistoryItem } from "./searchHistory/searchHistory";
import { addToHistory, useSearchHistory } from "./searchHistory/historyStorage";
import { useAnnouncements, type LocalNews } from "./notifications/announcements";
import { getClientId } from "./clientId";
import type { SteamUser } from "./pages/userProfile/userProfile";
import type { SearchData } from './cardContainer/cardContainer';
import { useLang } from './i18n/LanguageContext';


const API = '';
const TRACK_SECONDS = 6000;      // окно отслеживания (совпадает с TTL на бэке через durationMs)
const STATUS_POLL_MS = 10000;    // бэк отслеживает игроков каждые 10с
const MAX_EVENTS = 100;
const HISTORY_SHOWN_GUEST = 5;  // сколько записей истории видит гость
const HISTORY_SHOWN_USER = 10;  // и залогиненный пользователь

// Последний известный статус игрока — чтобы ловить переходы между опросами.
interface StatusSnapshot {
  serverId: string | null;
  serverName: string | null; // имя serverId на момент снимка (бэк резолвит его в /status)
  online: boolean;
}


// Ссылка-приглашение в сессию: /?room=CODE. Код откладываем в localStorage (переживёт
// редирект на вход через Steam), убираем из адресной строки и открываем вкладку «Сессия».
function takeInviteFromUrl(): boolean {
  try {
    const url = new URL(window.location.href);
    const code = url.searchParams.get('room');
    if (!code) return false;
    localStorage.setItem(PENDING_ROOM_KEY, code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8));
    url.searchParams.delete('room');
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    return true;
  } catch {
    return false;
  }
}

// Вернулись после входа через Steam с отложенным приглашением — сразу на «Сессию».
function hasPendingInvite(): boolean {
  try {
    return Boolean(localStorage.getItem(PENDING_ROOM_KEY));
  } catch {
    return false;
  }
}

function requestUntrack(steamId: string) {
  fetch(`${API}/api/untrack`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Client-Id': getClientId() },
    body: JSON.stringify({ steamId }),
  }).catch(() => {});
}

const App = () => {
  const { t } = useLang();

  const [cards, setCards] = useState<PlayerData[]>([]);
  const [trackingMap, setTrackingMap] = useState<Record<string, number>>({});

  const [searchQuery, setSearchQuery] = useState<SearchData | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState<string>(() =>
    takeInviteFromUrl() || hasPendingInvite() ? 'session' : 'search'
  );

  const [isAddingCard, setIsAddingCard] = useState<boolean>(false);


  // Журнал отслеживания (правая колонка)
  const [trackEvents, setTrackEvents] = useState<NotifEvent[]>([]);
  const [user, setUser] = useState<SteamUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  // Папки игроков: гость — localStorage, вошедший — сервер (синхронизация между устройствами)
  const groupsApi = useGroups(user?.steamId ?? null, authLoading);

  // История поиска (до 100): гость — браузер, вошедший — аккаунт
  const [history, setHistory] = useSearchHistory(user?.steamId ?? null, authLoading);

  // Колокольчик: оповещения из админ-панели + встроенная новость. Просмотренное пропадает.
  const localNews = useMemo<LocalNews[]>(() => [
    { id: 'local-docs-sessions-2026-12', title: 'RustScout', message: t('app.systemNotifDocsSessions'), createdAt: Date.parse('2026-12-25T00:00:00') },
  ], [t]);
  const announcements = useAnnouncements(localNews, user?.steamId ?? null, authLoading);

  useEffect(() => {
  fetch(`${API}/api/me`, { credentials: 'include' })
    .then((res) => {
      if (!res.ok) {
        setUser(null);
        return null;
      }
      return res.json();
    })
    .then((data) => {
      if (data) setUser(data);
    })
    .catch(() => setUser(null))
    .finally(() => setAuthLoading(false));
    
}, []);



  const serverNamesRef = useRef<Record<string, string>>({});
  const prevStatusRef = useRef<Record<string, StatusSnapshot>>({});


  const handleLogout = async () => {
    try {
      await fetch(`${API}/api/auth/logout`, { method: 'POST', credentials: 'include'});
    } finally {
      setUser(null);
      setCurrentPage('search');
    }
  };


  const serverName = useCallback((id: string | null | undefined): string => {
    if (!id) return t('app.unknownServer');
    return serverNamesRef.current[String(id)] || t('app.serverFallback', { id });
  }, [t]);

  const addTrackEvent = useCallback((input: NotifInput) => {
    setTrackEvents((prev) =>
      [{ ...input, id: makeNotifId(), timestamp: Date.now(), read: false }, ...prev].slice(0, MAX_EVENTS)
    );
  }, []);

  const clearTrackEvents = useCallback(() => setTrackEvents([]), []);


  // Карта id сервера -> имя (для читаемых записей журнала)
  useEffect(() => {
    fetch(`${API}/api/servers`)
      .then((r) => r.json())
      .then((j) => {
        if (j?.success && Array.isArray(j.data)) {
          const map: Record<string, string> = {};
          for (const s of j.data) map[String(s.id)] = s.name;
          serverNamesRef.current = map;
        }
      })
      .catch(() => {});
  }, []);

  // Обратный отсчёт отслеживания — работает всегда, независимо от открытой страницы
  useEffect(() => {
    const interval = window.setInterval(() => {
      setTrackingMap((prevMap) => {
        if (!Object.values(prevMap).some((s) => s > 0)) return prevMap;
        const updated: Record<string, number> = {};
        for (const [id, seconds] of Object.entries(prevMap)) {
          if (seconds > 1) updated[id] = seconds - 1;
          else requestUntrack(id); // истёк — снимаем на бэке и убираем из карты
        }
        return updated;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  // Опрос статуса отслеживаемых игроков + детект переходов — тоже всегда
  const trackedKey = Object.keys(trackingMap).sort().join(',');
  useEffect(() => {
    if (!trackedKey) return;
    let cancelled = false;

    const poll = async () => {
      try {
        const res = await fetch(`${API}/api/status`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Client-Id': getClientId() },
          body: JSON.stringify({}),
        });
        const json = await res.json();
        if (cancelled || !json.success || !Array.isArray(json.data)) return;

        const rows = json.data as any[];
        const bySteam: Record<string, any> = {};
        rows.forEach((s) => { bySteam[s.steamId] = s; });

        // Бэк теперь резолвит имена серверов сам — подмешиваем их в карту,
        // чтобы serverName() отдавал имя и для серверов вне топ-списка.
        for (const s of rows) {
          if (s.currentServerId && s.currentServerName)
            serverNamesRef.current[String(s.currentServerId)] = s.currentServerName;
          if (s.initialServerId && s.initialServerName)
            serverNamesRef.current[String(s.initialServerId)] = s.initialServerName;
          if (s.serverId && s.serverName)
            serverNamesRef.current[String(s.serverId)] = s.serverName;
        }

        const events: NotifInput[] = [];
        for (const s of rows) {
          const key = String(s.steamId);
          const nowServer: string | null = s.currentServerId ? String(s.currentServerId) : null;
          const nowServerName: string | null = s.currentServerName || null;
          const nowOnline = Boolean(s.isOnline);
          const initialServer: string | null = s.initialServerId ? String(s.initialServerId) : null;
          const backHome = Boolean(nowServer && initialServer && nowServer === initialServer);
          const prev = prevStatusRef.current[key];
          const who = s.personaname || key;
          // Имя прошлого сервера: снимок надёжнее карты (её могли не успеть заполнить).
          const fromName = prev?.serverName || serverName(prev?.serverId);

          const toName = nowServerName || serverName(nowServer);

          if (prev) {
            if (prev.serverId && nowServer && prev.serverId !== nowServer) {
              // Смена сервера. Если это возврат на исходный — отдельное событие.
              events.push(
                backHome
                  ? {
                      type: 'returned', steamId: key, player: who,
                      serverFrom: fromName, serverTo: toName,
                      message: t('app.eventReturned', { server: toName }),
                    }
                  : {
                      type: 'switched', steamId: key, player: who,
                      serverFrom: fromName, serverTo: toName,
                      message: t('app.eventSwitched', { from: fromName, to: toName }),
                    }
              );
            } else if (prev.serverId && !nowServer) {
              events.push({
                type: 'left', steamId: key, player: who,
                serverFrom: fromName, serverTo: null,
                message: t('app.eventLeft', { server: fromName }),
              });
            } else if (!prev.online && nowOnline && nowServer) {
              const initialName = s.initialServerName || serverName(initialServer);
              events.push(
                backHome
                  ? {
                      type: 'returned', steamId: key, player: who,
                      serverFrom: null, serverTo: toName,
                      message: t('app.eventReturned', { server: toName }),
                    }
                  : initialServer
                  ? {
                      // Вернулся в игру, но НЕ на отслеживаемый сервер — это по сути
                      // смена сервера, так пользователю понятнее, чем «снова в игре».
                      type: 'switched', steamId: key, player: who,
                      serverFrom: initialName, serverTo: toName,
                      message: t('app.eventOnlineSwitched', { from: initialName, to: toName }),
                    }
                  : {
                      type: 'online', steamId: key, player: who,
                      serverFrom: null, serverTo: toName,
                      message: t('app.eventOnline', { server: toName }),
                    }
              );
            }
          }
          prevStatusRef.current[key] = {
            serverId: nowServer,
            serverName: nowServer ? toName : null,
            online: nowOnline,
          };
        }

        if (cancelled) return;

        events.forEach(addTrackEvent);
        if (events.some((e) => SOUND_TYPES.has(e.type))) playAlert();

        setCards((prev) =>
          prev.map((card) => {
            const s = bySteam[cardKey(card)];
            if (!s) return card;

            let currentServer = card.currentServer ?? null;
            if (s.currentServerId) {
              const newId = String(s.currentServerId);
              const sameServer = card.currentServer?.id === newId;
              currentServer = {
                id: newId,
                // при смене сервера подставляем актуальное имя, ip старого сервера не тащим
                name: sameServer && card.currentServer?.name
                  ? card.currentServer.name
                  : serverName(newId),
                ip: sameServer ? card.currentServer?.ip : undefined,
              };
            } else {
              currentServer = null;
            }

            return {
              ...card,
              isOnline: s.isOnline,
              hasLeftInitialServer: s.hasLeftInitialServer,
              currentServer,
            };
          })
        );
      } catch {
        /* сеть моргнула — пропускаем цикл */
      }
    };

    poll();
    const id = window.setInterval(poll, STATUS_POLL_MS);
    return () => { cancelled = true; clearInterval(id); };
  }, [trackedKey, serverName, addTrackEvent, t]);

  const toggleTracking = useCallback(async (player: PlayerData) => {
    const steamId = cardKey(player);
    if (!player.bmId) return;

    if ((trackingMap[steamId] || 0) > 0) {
      setTrackingMap((prev) => {
        const next = { ...prev };
        delete next[steamId];
        return next;
      });
      delete prevStatusRef.current[steamId];
      requestUntrack(steamId);
      return;
    }

    primeAudio(); // разблокировка звука в рамках клика

    const serverId = player.initialServerId || player.currentServer?.id || null;
    if (!serverId && !player.bmId) {
      console.error('Отслеживание: нет ни сервера, ни bmId');
      return;
    }

    try {
      const res = await fetch(`${API}/api/track`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Client-Id': getClientId() },
        body: JSON.stringify({
          steamId,
          bmId: player.bmId,
          personaname: player.steam?.personaname,
          serverId,
          durationMs: TRACK_SECONDS * 1000,
        }),
      });
      const json = await res.json();
      if (!json.success) {
        console.error('Не удалось начать отслеживание:', json.error);
        return;
      }
      setTrackingMap((prev) => ({ ...prev, [steamId]: TRACK_SECONDS }));
    } catch (err) {
      console.error('Ошибка запроса отслеживания:', err);
    }
  }, [trackingMap]);

  // Игрок, открытый в комнате «Сессии»: положить в свои карточки (если ещё нет).
  const hasCard = (player: PlayerData) => cards.some((c) => cardKey(c) === cardKey(player)
    || Boolean(c.bmId && player.bmId && String(c.bmId) === String(player.bmId)));

  const addCardFromRoom = (player: PlayerData): 'added' | 'exists' | 'full' => {
    if (hasCard(player)) return 'exists';
    if (cards.length >= MAX_CARDS) return 'full';
    setCards((prev) => (prev.length >= MAX_CARDS ? prev : [player, ...prev]));
    return 'added';
  };

  // Отслеживание работает по карточкам (журнал, статусы) — поэтому игрок сначала попадает в них.
  const trackFromRoom = (player: PlayerData): 'ok' | 'full' => {
    const isTracked = (trackingMap[cardKey(player)] || 0) > 0;
    if (!isTracked && addCardFromRoom(player) === 'full') return 'full';
    toggleTracking(player);
    return 'ok';
  };

  const deleteCard = useCallback((steamId: string) => {
    setCards((prev) => prev.filter((c) => cardKey(c) !== steamId));
    // Снимаем с отслеживания только этого игрока — таймеры остальных не трогаем
    setTrackingMap((prev) => {
      if (!(steamId in prev)) return prev;
      const next = { ...prev };
      delete next[steamId];
      return next;
    });
    delete prevStatusRef.current[steamId];
    requestUntrack(steamId);
  }, []);
  
  const handleSearch = (steamId: string, serverIdOrName: string, serverName?: string) => {
    if (!steamId) return;
    setSearchError(null);
    setSearchQuery({
      steamId: steamId.trim(),
      serverId: serverIdOrName ? serverIdOrName.trim() : '',
      mode: 'steam',
      query: steamId.trim(),
      serverName: serverName || null,
      timestamp: Date.now(),
    });
  };

  // nick передаётся, когда игрока выбрали из подсказок по нику: ищем по bmId, а в историю пишем ник
  const handleSearchBm = (bmId: string, nick?: string) => {
    setSearchError(null);
    setSearchQuery({ bmId, mode: nick ? 'nick' : 'bm', query: nick ?? bmId, timestamp: Date.now() });
  };

  const handleSearchDone = (search: SearchData, player: PlayerData | null) => {
    const item: SearchHistoryItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      mode: search.mode ?? (search.bmId ? 'bm' : 'steam'),
      query: search.query ?? search.steamId ?? search.bmId ?? '',
      bmId: player?.bmId ?? search.bmId ?? null,
      serverId: search.serverId || null,
      serverName: player?.currentServer?.name ?? search.serverName ?? null,
      found: Boolean(player),
      playerName: player ? player.steam?.personaname || player.bmName || null : null,
      avatar: player?.steam?.avatarfull || null,
      searchedAt: Date.now(),
    };
    setHistory((prev) => addToHistory(prev, item));
  };

  const repeatSearch = (item: SearchHistoryItem) => {
    if (isAddingCard) return;
    if (item.mode === 'steam') {
      handleSearch(item.query, item.serverId ?? item.serverName ?? '', item.serverName ?? undefined);
    } else if (item.mode === 'nick' && item.bmId) {
      handleSearchBm(item.bmId, item.query);
    } else if (item.mode === 'bm') {
      handleSearchBm(item.query);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <>
      <Navbar
        user={user}
        onOpenProfile={() => setCurrentPage('profile')}
        onOpenAdmin={user?.isAdmin ? () => setCurrentPage('admin') : undefined}
        onSelectTab={(tab) => setCurrentPage(tab.toLocaleLowerCase())}
        activeTab={currentPage}
        notifications={announcements.items}
        onClearNotifications={announcements.clear}
        onMarkAllRead={announcements.markAllRead}
        authLoading={authLoading}
      />

      {currentPage === 'search' && (
        <>
          <Search onSearch={handleSearch} onSearchBm={handleSearchBm} errorReason={searchError} isSearching={isAddingCard} />
          <CardContainer
            searchQuery={searchQuery}
            cards={cards}
            setCards={setCards}
            trackingMap={trackingMap}
            setSearchQuery={setSearchQuery}
            setSearchError={setSearchError}
            onToggleTracking={toggleTracking}
            onDeleteCard={deleteCard}
            trackEvents={trackEvents}
            onClearTrackEvents={clearTrackEvents}
            isAddingCard={isAddingCard}
            setIsAddingCard={setIsAddingCard}
            onSearchDone={handleSearchDone}
            groupsApi={groupsApi}
          />
          <SearchHistory
            isLoggedIn={!!user}
            items={history.slice(0, user ? HISTORY_SHOWN_USER : HISTORY_SHOWN_GUEST)}
            onRepeat={repeatSearch}
            onRemove={(id) => setHistory((prev) => prev.filter((h) => h.id !== id))}
            onClear={() => setHistory([])}
          />
          <ContactsSection />
        </>
      )}

      {currentPage === 'roadmap' && (
        <Roadmap />
      )}

      {currentPage === 'profile' && (
        <UserProfile
          user={user}
          loading={authLoading}
          onLogout={handleLogout}
          history={history}
          onRepeatSearch={(item) => { setCurrentPage('search'); repeatSearch(item); }}
          onRemoveHistory={(id) => setHistory((prev) => prev.filter((h) => h.id !== id))}
          onClearHistory={() => setHistory([])}
        />
      )}

      {currentPage === 'info' && (
        <div className="infoContainer">
          <h1>{t('app.infoTitle')}</h1>
          <p>{t('app.infoText')}</p>
        </div>
      )}

      {currentPage === 'main' && (
        <MainPage
        onNavigateSearch={() => setCurrentPage('search')}
        onNavigateDocs={() => { setCurrentPage('documentation'); window.scrollTo({ top: 0 }); }}
        />

      )}

      {currentPage === 'admin' && user?.isAdmin && (
        <AdminPage />
      )}

      {currentPage === 'documentation' && (
        <DocsPage onNavigate={(page) => { setCurrentPage(page); window.scrollTo({ top: 0 }); }} />
      )}

      {currentPage === 'session' && (
        <SessionPage
          user={user}
          authLoading={authLoading}
          cards={cards}
          onOpenDocs={() => { setCurrentPage('documentation'); window.scrollTo({ top: 0 }); }}
          groupsApi={groupsApi}
          trackingMap={trackingMap}
          trackTotalSeconds={TRACK_SECONDS}
          trackEvents={trackEvents}
          onToggleTracking={trackFromRoom}
          onAddToCards={addCardFromRoom}
        />
      )}
    </>
  );
};

export default App;
