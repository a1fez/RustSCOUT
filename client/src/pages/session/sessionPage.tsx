import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  LuCopy, LuCheck, LuLink, LuLock, LuLockOpen, LuRefreshCw, LuLogOut,
  LuCrown, LuX, LuExternalLink, LuPlus, LuUsers, LuLogIn, LuBookOpen,
  LuDoorOpen, LuSearch, LuShare2,
} from 'react-icons/lu';
import { SiSteam } from 'react-icons/si';
import Search from '../../search/search';
import { ClanResults, type ClanCandidate } from '../../search/clanResults';
import { PlayerAvatar } from '../../playerAvatar/playerAvatar';
import { cardKey, type PlayerData } from '../../cardContainer/player';
import { PlayerModal } from '../../cardContainer/playerModal';
import { memberFromPlayer, MAX_GROUPS, type GroupsApi } from '../../groups/groups';
import type { NotifEvent } from '../../notifications/notification';
import { formatRelativeTime } from '../../notifications/notification';
import { useLang } from '../../i18n/LanguageContext';
import type { SteamUser } from '../userProfile/userProfile';
import './sessionPage.css';

const POLL_MS = 5000;
export const PENDING_ROOM_KEY = 'rustscout_pending_room';

// ─── Модель ответа /api/rooms/* (см. server/service/sessionRooms.js) ───
interface RoomMember {
  steamId: string;
  name: string;
  avatar: string;
  joinedAt: number;
  isOwner: boolean;
  present: boolean;
}

interface RoomPlayer {
  key: string;
  steamId: string | null;
  bmId: string | null;
  name: string;
  avatar: string;
  profileUrl: string | null;
  addedBy: { steamId: string; name: string };
  addedAt: number;
  isOnline: boolean;
  serverId: string | null;
  serverName: string | null;
  canRemove: boolean;
}

interface FeedEvent {
  id: string;
  at: number;
  type: string;
  actor?: string;
  target?: string;
  from?: string | null;
  to?: string | null;
}

interface RoomState {
  room: { id: string; name: string; code: string; locked: boolean; createdAt: number; isOwner: boolean };
  me: string;
  members: RoomMember[];
  players: RoomPlayer[];
  feed: FeedEvent[];
  limits: { members: number; players: number };
}

interface PeekInfo {
  name: string;
  members: number;
  maxMembers: number;
  locked: boolean;
}

class ApiError extends Error {
  status: number;
  constructor(reason: string, status: number) {
    super(reason);
    this.status = status;
  }
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/rooms${path}`, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.success) throw new ApiError(json.reason || 'generic', res.status);
  return json.data as T;
}

const formatCode = (code: string) => (code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code);
const inviteLink = (code: string) => `${window.location.origin}/?room=${code}`;

function readPending(): string | null {
  try {
    return localStorage.getItem(PENDING_ROOM_KEY);
  } catch {
    return null;
  }
}

function clearPending() {
  try {
    localStorage.removeItem(PENDING_ROOM_KEY);
  } catch {
    /* ignore */
  }
}

interface SessionPageProps {
  user: SteamUser | null;
  authLoading: boolean;
  cards: PlayerData[];
  onOpenDocs?: () => void;
  // Карточка игрока из комнаты: статистика, папки, отслеживание — как на главной
  groupsApi: GroupsApi;
  trackingMap: Record<string, number>;
  trackTotalSeconds: number;
  trackEvents: NotifEvent[];
  /** Добавить в свои карточки и поставить/снять отслеживание. */
  onToggleTracking: (player: PlayerData) => 'ok' | 'full';
  onAddToCards: (player: PlayerData) => 'added' | 'exists' | 'full';
}

const PLAYER_CACHE_MS = 60_000; // повторное открытие той же карточки в течение минуты — без запроса

export const SessionPage: React.FC<SessionPageProps> = ({
  user, authLoading, cards, onOpenDocs, groupsApi, trackingMap, trackTotalSeconds, trackEvents, onToggleTracking, onAddToCards,
}) => {
  const { t, tf } = useLang();

  // ── Карточка игрока из комнаты ──
  const [openPlayer, setOpenPlayer] = useState<PlayerData | null>(null);
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const playerCache = useRef(new Map<string, { data: PlayerData; at: number }>());

  const [state, setState] = useState<RoomState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [clanQuery, setClanQuery] = useState<{ tag: string; nonce: number } | null>(null);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const [, forceTick] = useState(0);

  const [roomName, setRoomName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [pending, setPending] = useState<string | null>(readPending);
  const [peek, setPeek] = useState<PeekInfo | null>(null);

  const hadRoomRef = useRef(false);

  const errText = (reason: string | null) =>
    reason ? tf(`session.errors.${reason}`, tf(`errors.${reason}`, t('errors.generic'))) : '';

  // Комната пропала между опросами — нас выгнали или она закрылась.
  const applyState = useCallback((next: RoomState | null) => {
    if (!next && hadRoomRef.current) setNotice('removed');
    hadRoomRef.current = Boolean(next);
    setState(next);
  }, []);

  // Текущая комната пользователя при открытии страницы
  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoading(false);
      return;
    }
    api<RoomState | null>('/current')
      .then((data) => { hadRoomRef.current = Boolean(data); setState(data); })
      .catch(() => setState(null))
      .finally(() => setLoading(false));
  }, [user, authLoading]);

  // Приглашение по ссылке: показываем, что за комната (работает и без входа)
  useEffect(() => {
    if (!pending) {
      setPeek(null);
      return;
    }
    setJoinCode(formatCode(pending));
    api<PeekInfo>(`/peek/${encodeURIComponent(pending)}`)
      .then(setPeek)
      .catch((e: ApiError) => {
        setError(e.message);
        clearPending();
        setPending(null);
      });
  }, [pending]);

  // Приглашение в ту же комнату, где пользователь уже состоит, — просто забываем его.
  const roomCode = state?.room.code;
  useEffect(() => {
    if (pending && roomCode && pending === roomCode) {
      clearPending();
      setPending(null);
    }
  }, [pending, roomCode]);

  // Опрос состояния комнаты, пока она открыта и вкладка видна
  const roomId = state?.room.id;
  useEffect(() => {
    if (!roomId) return;
    let cancelled = false;
    const poll = () => {
      if (document.visibilityState !== 'visible') return;
      api<RoomState>('/state')
        .then((data) => { if (!cancelled) applyState(data); })
        .catch((e: ApiError) => {
          if (!cancelled && e.status === 404) applyState(null);
        });
    };
    const id = window.setInterval(poll, POLL_MS);
    document.addEventListener('visibilitychange', poll);
    return () => {
      cancelled = true;
      clearInterval(id);
      document.removeEventListener('visibilitychange', poll);
    };
  }, [roomId, applyState]);

  // Относительное время в ленте
  useEffect(() => {
    const id = window.setInterval(() => forceTick((n) => n + 1), 15000);
    return () => clearInterval(id);
  }, []);

  const run = async (fn: () => Promise<RoomState | null | void>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const data = await fn();
      if (data !== undefined) applyState(data);
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  const createRoom = () =>
    run(() => api<RoomState>('/', { method: 'POST', body: JSON.stringify({ name: roomName }) }));

  // Демо (только dev): после кнопки «Демо-комната» комната создаётся сама.
  const autoRoomRef = useRef(false);
  useEffect(() => {
    if (!import.meta.env.DEV || autoRoomRef.current || loading || state || !user) return;
    if (sessionStorage.getItem('rustscout_demo_autoroom') !== '1') return;
    autoRoomRef.current = true;
    sessionStorage.removeItem('rustscout_demo_autoroom');
    run(() => api<RoomState>('/', { method: 'POST', body: JSON.stringify({ name: 'Демо-комната' }) }));
  }, [loading, state, user]); // eslint-disable-line react-hooks/exhaustive-deps

  const joinRoom = (code = joinCode) =>
    run(async () => {
      const data = await api<RoomState>('/join', { method: 'POST', body: JSON.stringify({ code }) });
      clearPending();
      setPending(null);
      return data;
    });

  const leaveRoom = () => {
    if (!window.confirm(t('session.leaveConfirm'))) return;
    run(async () => {
      await api('/leave', { method: 'POST' });
      hadRoomRef.current = false;
      setState(null);
    });
  };

  const toggleLock = () =>
    run(() => api<RoomState>('/lock', { method: 'POST', body: JSON.stringify({ locked: !state?.room.locked }) }));

  const rotateCode = () => {
    if (!window.confirm(t('session.rotateConfirm'))) return;
    run(() => api<RoomState>('/rotate', { method: 'POST' }));
  };

  const kick = (m: RoomMember) => {
    if (!window.confirm(t('session.kickConfirm', { name: m.name }))) return;
    run(() => api<RoomState>('/kick', { method: 'POST', body: JSON.stringify({ steamId: m.steamId }) }));
  };

  const removePlayer = (p: RoomPlayer) =>
    run(() => api<RoomState>(`/players/${encodeURIComponent(p.key)}`, { method: 'DELETE' }));

  // Клик по игроку — полные данные (один обычный запрос, как поиск) и та же карточка, что на главной.
  const openRoomPlayer = async (p: RoomPlayer) => {
    if (loadingKey) return;
    const cached = playerCache.current.get(p.key);
    if (cached && Date.now() - cached.at < PLAYER_CACHE_MS) {
      setOpenPlayer(cached.data);
      return;
    }
    if (!p.bmId && !p.steamId) return;
    setLoadingKey(p.key);
    setError(null);
    try {
      const res = await fetch(p.bmId ? `/api/player/bm/${p.bmId}` : `/api/player/${p.steamId}`, { credentials: 'include' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.matched === false) throw new Error(data.reason || 'load');
      const player: PlayerData = { ...data, initialServerId: data.currentServer?.id || null };
      playerCache.current.set(p.key, { data: player, at: Date.now() });
      setOpenPlayer(player);
    } catch (err) {
      const reason = (err as Error).message;
      setNotice(reason === 'rate_limited' ? t('errors.rate_limited') : t('session.loadFailed'));
    } finally {
      setLoadingKey(null);
    }
  };

  // Папки, в которых лежит игрок комнаты (точки на плашке)
  const foldersOf = (p: RoomPlayer) => groupsApi.groups.filter((g) => g.members.some((m) =>
    (p.bmId && m.bmId === p.bmId) || (p.steamId && m.steamId === p.steamId)));

  const inCards = (pl: PlayerData) => cards.some((c) => cardKey(c) === cardKey(pl)
    || Boolean(c.bmId && pl.bmId && String(c.bmId) === String(pl.bmId)));

  // Пакет из поиска по клану: всех отмеченных — в общий список комнаты.
  const addClan = async (picked: ClanCandidate[]) => {
    setAdding(true);
    setError(null);
    setNotice(null);
    try {
      const data = await api<RoomState & { batch?: { added: number; skipped: unknown[]; notFound: number } }>(
        '/players/batch',
        { method: 'POST', body: JSON.stringify({ bmIds: picked.map((p) => p.bmId) }) }
      );
      applyState(data);
      if (data.batch) setNotice(t('session.batchResult', { added: data.batch.added, missed: data.batch.skipped.length + data.batch.notFound }));
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setAdding(false);
    }
  };

  const addPlayer = async (body: Record<string, string>) => {
    setAdding(true);
    setSearchError(null);
    setError(null);
    try {
      applyState(await api<RoomState>('/players', { method: 'POST', body: JSON.stringify(body) }));
    } catch (e) {
      const reason = (e as ApiError).message;
      // Ошибки поиска показывает сам блок поиска; ошибки комнаты (лимит, дубль) — баннер.
      if (tf(`errors.${reason}`, '') !== '') setSearchError(reason);
      else setError(reason);
    } finally {
      setAdding(false);
    }
  };

  const copy = async (what: 'code' | 'link') => {
    if (!state) return;
    const text = what === 'code' ? formatCode(state.room.code) : inviteLink(state.room.code);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      window.setTimeout(() => setCopied(null), 1600);
    } catch {
      window.prompt('', text);
    }
  };

  const login = () => {
    // Код приглашения уже лежит в localStorage — переживёт редирект на Steam и обратно.
    window.location.href = '/api/auth/steam';
  };

  const feedText = (e: FeedEvent) =>
    t(`session.feed.${e.type}`, {
      actor: e.actor ?? '—',
      target: e.target ?? '—',
      from: e.from || t('session.unknownServer'),
      to: e.to || t('session.unknownServer'),
    });

  // ─────────────────────────── Рендер ───────────────────────────

  const header = (
    // Шапка одинаковой структуры во всех состояниях — страница не прыгает при входе в комнату.
    <header className="sessionHeader">
      <div className="sessionHeaderText">
        <span className="sessionBadge">{t('session.kicker')}</span>
        <h1 className="sessionTitle">{state ? state.room.name : t('session.title')}</h1>
        <p className="sessionLead">
          {state
            ? t('session.limitsLine', {
                members: state.members.length, maxMembers: state.limits.members,
                players: state.players.length, maxPlayers: state.limits.players,
              })
            : t('session.lead')}
        </p>
      </div>
      {onOpenDocs && (
        <button type="button" className="sessionChip" onClick={onOpenDocs}>
          <LuBookOpen /> {t('session.docsLink')}
        </button>
      )}
    </header>
  );

  const banner = (error || notice) && (
    <p className={`sessionBanner ${error ? 'isError' : ''}`} role="status">
      {error ? errText(error) : notice === 'removed' ? t('session.removedNotice') : notice}
    </p>
  );

  const inviteBlock = user && peek && pending && (
    <div className="sessionInvite">
      <span className="sessionInviteKicker">{t('session.inviteKicker')}</span>
      <p>
        {peek.locked
          ? t('session.inviteLocked')
          : t('session.inviteText', { name: peek.name, members: peek.members, max: peek.maxMembers })}
      </p>
      <div className="sessionInviteActions">
        {!peek.locked && (
          <button type="button" className="sessionPrimaryBtn" disabled={busy} onClick={() => joinRoom(pending)}>
            {t('session.inviteJoin')}
          </button>
        )}
        <button
          type="button"
          className="sessionTextBtn"
          onClick={() => { clearPending(); setPending(null); setJoinCode(''); }}
        >
          {t('session.inviteDismiss')}
        </button>
      </div>
    </div>
  );

  if (authLoading || loading) {
    return (
      <div className="sessionView">
        {header}
        <div className="sessionBody"><div className="sessionSkeleton" /></div>
      </div>
    );
  }

  // ── Гость ──
  if (!user) {
    return (
      <div className="sessionView">
        {header}
        <div className="sessionBody">
          {banner}
          {peek && (
            <div className="sessionInvite">
              <span className="sessionInviteKicker">{t('session.inviteKicker')}</span>
              <p>{t('session.inviteLogin', { name: peek.name })}</p>
            </div>
          )}
          <section className="sessionGate">
            <div>
              <h2 className="sessionH2">{t('session.loginTitle')}</h2>
              <p className="sessionMuted">{t('session.loginText')}</p>
              <button type="button" className="sessionPrimaryBtn" onClick={login}>
                {t('session.loginBtn')} <SiSteam />
              </button>
              {import.meta.env.DEV && (
                <button
                  type="button"
                  className="sessionDemoBtn"
                  onClick={() => import('../../dev/demo').then((m) => m.enableDemo(true))}
                >
                  Демо-комната без входа (dev)
                </button>
              )}
            </div>
            <ol className="sessionHow">
              {(['1', '2', '3'] as const).map((n) => (
                <li key={n}>
                  <span className="sessionHowIcon">{n === '1' ? <LuDoorOpen /> : n === '2' ? <LuShare2 /> : <LuSearch />}</span>
                  <span>{t(`session.how.${n}`)}</span>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    );
  }

  // ── Вошёл, но не в комнате ──
  if (!state) {
    return (
      <div className="sessionView">
        {header}
        <div className="sessionBody">
          {banner}
          {inviteBlock}

          <div className="sessionChoice">
            <form
              className="sessionPanel"
              onSubmit={(e) => { e.preventDefault(); createRoom(); }}
            >
              <span className="sessionPanelIcon"><LuPlus /></span>
              <h2 className="sessionH2">{t('session.createTitle')}</h2>
              <p className="sessionMuted">{t('session.createText')}</p>
              <input
                className="sessionInput"
                value={roomName}
                maxLength={40}
                onChange={(e) => setRoomName(e.target.value)}
                placeholder={t('session.namePlaceholder')}
              />
              <button type="submit" className="sessionPrimaryBtn" disabled={busy}>
                <LuPlus /> {t('session.createBtn')}
              </button>
            </form>

            <form
              className="sessionPanel"
              onSubmit={(e) => { e.preventDefault(); joinRoom(); }}
            >
              <span className="sessionPanelIcon"><LuLogIn /></span>
              <h2 className="sessionH2">{t('session.joinTitle')}</h2>
              <p className="sessionMuted">{t('session.joinText')}</p>
              <input
                className="sessionInput sessionCodeInput"
                value={joinCode}
                maxLength={9}
                onChange={(e) => {
                  const raw = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
                  setJoinCode(raw.length > 4 ? `${raw.slice(0, 4)}-${raw.slice(4)}` : raw);
                }}
                placeholder={t('session.codePlaceholder')}
                spellCheck={false}
                autoComplete="off"
              />
              <button type="submit" className="sessionPrimaryBtn" disabled={busy || joinCode.replace('-', '').length !== 8}>
                {t('session.joinBtn')} <span className="sessionArrow">→</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  // ── В комнате ──
  const { room, members, players, feed, limits } = state;
  const roomKeys = new Set(players.map((p) => p.key));
  const shareable = cards.filter((c) => c.bmId || c.steamId);

  return (
    <div className="sessionView">
      {header}

      <div className="sessionBody">
        {banner}
        {inviteBlock}

        <section className="sessionBar">
          <div className="sessionCodeBox">
            <span className="sessionLabel">{t('session.codeLabel')}</span>
            <code className="sessionCode">{formatCode(room.code)}</code>
            <div className="sessionCopyRow">
              <button type="button" className="sessionChip" onClick={() => copy('code')}>
                {copied === 'code' ? <LuCheck /> : <LuCopy />} {copied === 'code' ? t('session.copied') : t('session.copyCode')}
              </button>
              <button type="button" className="sessionChip" onClick={() => copy('link')}>
                {copied === 'link' ? <LuCheck /> : <LuLink />} {copied === 'link' ? t('session.copied') : t('session.copyLink')}
              </button>
            </div>
          </div>

          <div className="sessionBarMeta">
            <span className="sessionLimits">
              <LuUsers />
              {t('session.presentCount', { n: members.filter((m) => m.present).length })}
            </span>
            {room.locked && <span className="sessionLockedBadge"><LuLock /> {t('session.lockedBadge')}</span>}
          </div>

          <div className="sessionBarActions">
            {room.isOwner && (
              <>
                <button type="button" className="sessionChip" disabled={busy} onClick={toggleLock}>
                  {room.locked ? <LuLockOpen /> : <LuLock />} {room.locked ? t('session.unlock') : t('session.lock')}
                </button>
                <button type="button" className="sessionChip" disabled={busy} onClick={rotateCode}>
                  <LuRefreshCw /> {t('session.rotate')}
                </button>
              </>
            )}
            <button type="button" className="sessionChip isDanger" disabled={busy} onClick={leaveRoom}>
              <LuLogOut /> {t('session.leave')}
            </button>
          </div>
        </section>
      </div>

      {/* Общий поиск — тот же компонент, что на странице поиска, но результат уходит в комнату */}
      <div className="sessionSearch">
        <Search
          onSearch={(steamId, server) => addPlayer({ steamId, server })}
          onSearchBm={(bmId) => addPlayer({ bmId })}
          onSearchClan={(tag) => setClanQuery({ tag, nonce: Date.now() })}
          errorReason={searchError}
          isSearching={adding}
        />
        {clanQuery && state && (
          <ClanResults
            tag={clanQuery.tag}
            nonce={clanQuery.nonce}
            alreadyIn={new Set(state.players.map((p) => p.bmId).filter((id): id is string => Boolean(id)))}
            freeSlots={Math.max(0, state.limits.players - state.players.length)}
            busy={adding}
            onAdd={addClan}
            onClose={() => setClanQuery(null)}
          />
        )}
        <p className="sessionSearchHint">{t('session.searchHint')}</p>
      </div>

      <div className="sessionBody">
        <div className="sessionGrid">
          <div className="sessionMain">
            <div className="sessionSectionHead">
              <span>{t('session.playersTitle')}</span>
              <span className="sessionCount">{players.length}/{limits.players}</span>
            </div>

            {players.length === 0 && !adding ? (
              <p className="sessionEmpty">{t('session.playersEmpty')}</p>
            ) : (
              <div className="sessionPlayers">
                {adding && <div className="sessionPlayer isSkeleton" />}
                {players.map((p) => (
                  <article
                    className={`sessionPlayer isClickable ${loadingKey === p.key ? 'isLoading' : ''}`}
                    key={p.key}
                    role="button"
                    tabIndex={0}
                    title={t('session.openPlayer')}
                    onClick={() => openRoomPlayer(p)}
                    onKeyDown={(e) => { if (e.key === 'Enter') openRoomPlayer(p); }}
                  >
                    {foldersOf(p).length > 0 && (
                      <span className="sessionPlayerFolders" title={foldersOf(p).map((g) => g.name).join(', ')}>
                        {foldersOf(p).slice(0, 4).map((g) => <span key={g.id} style={{ background: g.color }} />)}
                      </span>
                    )}
                    <span
                      className="sessionPlayerDot"
                      style={{
                        background: p.isOnline ? '#22c55e' : '#3f3f46',
                        boxShadow: p.isOnline ? '0 0 6px #22c55e' : 'none',
                      }}
                    />
                    <div className="sessionPlayerAvatar">
                      <PlayerAvatar src={p.avatar} alt={p.name} />
                    </div>
                    <div className="sessionPlayerInfo">
                      <span className="sessionPlayerName" title={p.name}>{p.name}</span>
                      <span className={`sessionPlayerStatus ${p.isOnline ? 'isOnline' : ''}`}>
                        {p.isOnline
                          ? `${t('session.online')} · ${p.serverName || t('session.unknownServer')}`
                          : t('session.offline')}
                      </span>
                      <span className="sessionPlayerMeta">
                        {t('session.addedBy', { name: p.addedBy.name })} · {formatRelativeTime(p.addedAt, t)}
                      </span>
                    </div>
                    <div className="sessionPlayerActions" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                      {p.profileUrl && (
                        <a href={p.profileUrl} target="_blank" rel="noopener noreferrer" title={t('session.steamProfile')}>
                          <LuExternalLink />
                        </a>
                      )}
                      {p.canRemove && (
                        <button type="button" title={t('session.remove')} disabled={busy} onClick={() => removePlayer(p)}>
                          <LuX />
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}

            {shareable.length > 0 && (
              <>
                <div className="sessionSectionHead">
                  <span>{t('session.fromCardsTitle')}</span>
                </div>
                <ul className="sessionShare">
                  {shareable.map((c) => {
                    const key = cardKey(c);
                    const inRoom = roomKeys.has(key);
                    const name = c.steam?.personaname || c.bmName || `BM ${c.bmId}`;
                    return (
                      <li key={key}>
                        <div className="sessionShareAvatar"><PlayerAvatar src={c.steam?.avatarfull} alt={name} /></div>
                        <span className="sessionShareName">{name}</span>
                        <button
                          type="button"
                          className="sessionChip"
                          disabled={inRoom || adding || players.length >= limits.players}
                          onClick={() =>
                            addPlayer(c.bmId ? { bmId: c.bmId } : { steamId: c.steamId!, server: c.initialServerId || c.currentServer?.id || '' })
                          }
                        >
                          {inRoom ? <><LuCheck /> {t('session.inRoom')}</> : <><LuPlus /> {t('session.addToRoom')}</>}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </div>

          <aside className="sessionAside">
            <div className="sessionBox">
              <div className="sessionBoxHead">{t('session.membersTitle')}</div>
              <ul className="sessionMembers">
                {members.map((m) => (
                  <li key={m.steamId}>
                    <div className="sessionMemberAvatar">
                      <PlayerAvatar src={m.avatar} alt={m.name} />
                      <span className={`sessionPresence ${m.present ? 'isPresent' : ''}`} title={m.present ? t('session.present') : t('session.away')} />
                    </div>
                    <span className="sessionMemberName" title={m.name}>
                      {m.name}
                      {m.steamId === state.me && <em> · {t('session.you')}</em>}
                    </span>
                    {m.isOwner && <LuCrown className="sessionCrown" title={t('session.ownerBadge')} />}
                    {room.isOwner && m.steamId !== state.me && (
                      <button type="button" className="sessionKick" disabled={busy} onClick={() => kick(m)}>
                        {t('session.kick')}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>

            <div className="sessionBox sessionFeedBox">
              <div className="sessionBoxHead">{t('session.feedTitle')}</div>
              {feed.length === 0 ? (
                <p className="sessionEmpty">{t('session.feedEmpty')}</p>
              ) : (
                <ul className="sessionFeed">
                  {feed.map((e) => (
                    <li key={e.id} className={`sessionFeedItem type-${e.type}`}>
                      <span className="sessionFeedText">{feedText(e)}</span>
                      <span className="sessionFeedTime">{formatRelativeTime(e.at, t)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </aside>
        </div>
      </div>

      {openPlayer && (
        <PlayerModal
          player={openPlayer}
          onClose={() => setOpenPlayer(null)}
          isTracking={(trackingMap[cardKey(openPlayer)] || 0) > 0}
          trackingTimer={trackingMap[cardKey(openPlayer)] || 0}
          trackTotalSeconds={trackTotalSeconds}
          onToggleTracking={(pl) => { if (onToggleTracking(pl) === "full") setNotice(t("session.cardsFull")); }}
          trackEvents={trackEvents.filter((e) => e.steamId === cardKey(openPlayer))}
          groups={groupsApi.groups}
          onToggleGroup={(id) => groupsApi.togglePlayer(id, openPlayer)}
          onCreateGroup={(name) => groupsApi.createGroup(name, [memberFromPlayer(openPlayer)])}
          canCreateGroup={groupsApi.groups.length < MAX_GROUPS}
          inCards={inCards(openPlayer)}
          onAddToCards={() => {
            const r = onAddToCards(openPlayer);
            if (r === "full") setNotice(t("session.cardsFull"));
            if (r === "added") setNotice(t("session.addedToCards", { name: openPlayer.steam?.personaname || openPlayer.bmName || "" }));
          }}
        />
      )}
    </div>
  );
};

export default SessionPage;
