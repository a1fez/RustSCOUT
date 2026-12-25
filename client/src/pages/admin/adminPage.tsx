import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  LuActivity, LuList, LuDoorOpen, LuPause, LuPlay, LuSearch, LuX, LuCrown, LuLock, LuTrash2, LuRefreshCw,
  LuMegaphone, LuEye, LuSend,
} from 'react-icons/lu';
import { NOTIF_META } from '../../notifications/notification';
import { PlayerAvatar } from '../../playerAvatar/playerAvatar';
import { useLang } from '../../i18n/LanguageContext';
import './adminPage.css';

const REFRESH_MS = 5000;
const BAR_COLOR = '#2fb563'; // проверено валидатором палитры на тёмной поверхности #0a0a0b

// Админка видна только владельцу, поэтому тексты держим здесь, а не в общем словаре.
const COPY = {
  ru: {
    badge: 'Админ', title: 'Панель управления', live: 'обновляется каждые 5 с', paused: 'пауза',
    tabs: { overview: 'Обзор', requests: 'Запросы', rooms: 'Комнаты', announce: 'Оповещения' },
    ann: {
      newTitle: 'Новое оповещение', titlePh: 'Заголовок (необязательно) — по умолчанию RustScout',
      textPh: 'Текст, который увидят все игроки в колокольчике…', kind: 'Тип', ttl: 'Показывать', color: 'Цвет', custom: 'Свой цвет',
      kinds: { info: 'Объявление', update: 'Обновление', alert: 'Важно' },
      ttls: { '1': '1 час', '24': '24 часа', '168': '7 дней', '720': '30 дней' },
      preview: 'Так это увидят игроки', send: 'Отправить всем', sent: 'Отправлено',
      active: 'Активные оповещения', empty: 'Активных оповещений нет',
      views: 'просмотрели', expires: 'до', noExpiry: 'бессрочно', by: 'от',
      del: 'Удалить', delConfirm: 'Удалить оповещение? Кто ещё не видел — уже не увидит.',
      how: 'Значок на колокольчике загорится выбранным цветом. Когда игрок откроет колокольчик, значок погаснет, но оповещение останется в списке, пока игрок сам не нажмёт «Очистить» (у вошедших — на всех устройствах).',
    },
    kpi: {
      requests5m: 'Запросов за 5 мин', requests1h: 'Запросов за час', uniqueIps1h: 'Уникальных IP за час',
      users1h: 'Пользователей за час', errors1h: 'Ошибок за час', rateLimited1h: 'Упёрлись в лимит',
      avgMs1h: 'Среднее время ответа', rooms: 'Активных комнат', roomPeople: 'Людей в комнатах',
    },
    chartTitle: 'Запросы по минутам · последний час', chartTip: '{n} запросов',
    topIps: 'Самые активные IP', topUsers: 'Самые активные пользователи', topRoutes: 'Популярные роуты', countries: 'Страны',
    guest: 'гость', errorsShort: 'ошибок {n}', none: 'Пока пусто',
    logInfo: 'В журнале {n} последних запросов · с {since}',
    searchPh: 'Путь, IP, ник, SteamID или код страны…', all: 'Все', onlyUsers: 'Только вошедшие',
    cols: { time: 'Время', req: 'Запрос', status: 'Код', ms: 'мс', who: 'Кто', ip: 'IP', where: 'Где', agent: 'Клиент' },
    shown: 'показано {shown} из {total}',
    roomsEmpty: 'Активных комнат нет', code: 'код', players: 'игроков', created: 'создана', activity: 'активность',
    present: 'на странице', close: 'Закрыть комнату', closeConfirm: 'Закрыть комнату «{name}» для всех участников?',
    roomsSummary: '{rooms} комнат · {people} участников · {present} сейчас на странице',
    forbidden: 'Нет доступа к админ-панели.', loadError: 'Не удалось загрузить данные.',
  },
  en: {
    badge: 'Admin', title: 'Control panel', live: 'refreshes every 5 s', paused: 'paused',
    tabs: { overview: 'Overview', requests: 'Requests', rooms: 'Rooms', announce: 'Announcements' },
    ann: {
      newTitle: 'New announcement', titlePh: 'Title (optional) — defaults to RustScout',
      textPh: 'Text every player will see in the bell…', kind: 'Type', ttl: 'Show for', color: 'Color', custom: 'Custom color',
      kinds: { info: 'Notice', update: 'Update', alert: 'Important' },
      ttls: { '1': '1 hour', '24': '24 hours', '168': '7 days', '720': '30 days' },
      preview: 'What players will see', send: 'Send to everyone', sent: 'Sent',
      active: 'Active announcements', empty: 'No active announcements',
      views: 'viewed', expires: 'until', noExpiry: 'no expiry', by: 'by',
      del: 'Delete', delConfirm: 'Delete this announcement? Players who have not seen it yet never will.',
      how: 'The bell badge lights up in the chosen color. Opening the bell turns the badge off, but the announcement stays in the list until the player presses "Clear" (for signed-in players — on every device).',
    },
    kpi: {
      requests5m: 'Requests, 5 min', requests1h: 'Requests, 1 h', uniqueIps1h: 'Unique IPs, 1 h',
      users1h: 'Users, 1 h', errors1h: 'Errors, 1 h', rateLimited1h: 'Rate-limited',
      avgMs1h: 'Avg response', rooms: 'Active rooms', roomPeople: 'People in rooms',
    },
    chartTitle: 'Requests per minute · last hour', chartTip: '{n} requests',
    topIps: 'Most active IPs', topUsers: 'Most active users', topRoutes: 'Top routes', countries: 'Countries',
    guest: 'guest', errorsShort: '{n} errors', none: 'Nothing yet',
    logInfo: 'Log holds the last {n} requests · since {since}',
    searchPh: 'Path, IP, name, SteamID or country code…', all: 'All', onlyUsers: 'Signed-in only',
    cols: { time: 'Time', req: 'Request', status: 'Code', ms: 'ms', who: 'Who', ip: 'IP', where: 'Where', agent: 'Client' },
    shown: '{shown} of {total} shown',
    roomsEmpty: 'No active rooms', code: 'code', players: 'players', created: 'created', activity: 'activity',
    present: 'on the page', close: 'Close room', closeConfirm: 'Close “{name}” for all members?',
    roomsSummary: '{rooms} rooms · {people} members · {present} on the page now',
    forbidden: 'No access to the admin panel.', loadError: 'Could not load data.',
  },
};

const fill = (s: string, p: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(p[k] ?? ''));

// ─── Модель ответов /api/admin/* ───
interface TopItem { key: string; count: number; last: number; errors: number }
interface Overview {
  requests5m: number; requests1h: number; errors1h: number; rateLimited1h: number;
  uniqueIps1h: number; users1h: number; avgMs1h: number;
  perMinute: { minute: number; count: number }[];
  topIps: (TopItem & { country: string | null; user: { steamId: string; name: string } | null; agent: string | null })[];
  topUsers: (TopItem & { name: string })[];
  topRoutes: TopItem[];
  countries: TopItem[];
  rooms: { active: number; members: number; present: number; players: number };
  logSize: number; oldestAt: number | null;
}
interface LogEntry {
  at: number; method: string; path: string; status: number; ms: number; ip: string;
  country: string | null; agent: string; user: { steamId: string; name: string } | null; clientId: string | null;
}
interface AdminRoom {
  id: string; name: string; code: string; locked: boolean; createdAt: number; lastActivity: number;
  players: number; events: number;
  members: { steamId: string; name: string; avatar: string; isOwner: boolean; present: boolean; lastSeen: number }[];
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`/api/admin${path}`, { credentials: 'include', cache: 'no-store' });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.success) throw new Error(res.status === 401 || res.status === 403 ? 'forbidden' : 'load');
  return json.data as T;
}

const time = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const dateTime = (ts: number) => new Date(ts).toLocaleString([], { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const ago = (ts: number) => {
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  return `${Math.floor(s / 3600)}h`;
};
const statusClass = (s: number) => (s >= 500 ? 'is5xx' : s >= 400 ? 'is4xx' : s >= 300 ? 'is3xx' : 'is2xx');

type Tab = 'overview' | 'requests' | 'rooms' | 'announce';
type AnnKind = 'info' | 'update' | 'alert';
const ANN_COLORS = ['#38bdf8', '#8b5cf6', '#f59e0b', '#ef4444', '#3fcf73', '#ec4899', '#e4e4e7'];
interface AdminAnnouncement {
  id: string; kind: AnnKind; color?: string; title: string; message: string; createdAt: number; expiresAt: number | null;
  author: { steamId: string; name: string } | null; views: number;
}

// ─── График: запросы по минутам (одна серия → без легенды, подсказка по наведению) ───
const MinuteChart = ({ data, tip }: { data: Overview['perMinute']; tip: string }) => {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.count));
  const W = 600, H = 120, gap = 2;
  const bw = W / data.length;
  const h = hover !== null ? data[hover] : null;

  return (
    <div className="adminChart" onMouseLeave={() => setHover(null)}>
      <span className="adminChartMax">{max}</span>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="requests per minute">
        <line x1="0" x2={W} y1={H - 0.5} y2={H - 0.5} className="adminChartBase" />
        {data.map((d, i) => {
          const bh = d.count === 0 ? 0 : Math.max(2, (d.count / max) * (H - 6));
          return (
            <g key={d.minute} onMouseEnter={() => setHover(i)}>
              {/* зона наведения шире самого столбика */}
              <rect x={i * bw} y={0} width={bw} height={H} fill="transparent" />
              {bh > 0 && (
                <rect
                  x={i * bw + gap / 2}
                  y={H - bh}
                  width={Math.max(1, bw - gap)}
                  height={bh}
                  rx={Math.min(2, (bw - gap) / 2)}
                  fill={BAR_COLOR}
                  opacity={hover === null || hover === i ? 1 : 0.45}
                />
              )}
            </g>
          );
        })}
      </svg>
      {h && hover !== null && (
        <div className="adminChartTip" style={{ left: `${((hover + 0.5) / data.length) * 100}%` }}>
          <strong>{fill(tip, { n: h.count })}</strong>
          <span>{new Date(h.minute).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
        </div>
      )}
      <div className="adminChartAxis">
        <span>−60m</span><span>−30m</span><span>now</span>
      </div>
    </div>
  );
};

export const AdminPage = () => {
  const { lang } = useLang();
  const c = COPY[lang];

  const [tab, setTab] = useState<Tab>('overview');
  const [live, setLive] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [overview, setOverview] = useState<Overview | null>(null);
  const [log, setLog] = useState<{ total: number; items: LogEntry[] } | null>(null);
  const [rooms, setRooms] = useState<AdminRoom[] | null>(null);
  const [anns, setAnns] = useState<AdminAnnouncement[] | null>(null);

  const [annTitle, setAnnTitle] = useState('');
  const [annText, setAnnText] = useState('');
  const [annKind, setAnnKind] = useState<AnnKind>('info');
  const [annColor, setAnnColor] = useState<string | null>(null); // null — цвет типа
  const previewColor = annColor ?? NOTIF_META[annKind].color;
  const [annTtl, setAnnTtl] = useState<'1' | '24' | '168' | '720'>('24');
  const [annBusy, setAnnBusy] = useState(false);
  const [annSent, setAnnSent] = useState(false);

  const [q, setQ] = useState('');
  const [status, setStatus] = useState<'' | '2xx' | '4xx' | '5xx'>('');
  const [onlyUsers, setOnlyUsers] = useState(false);

  const load = useCallback(async () => {
    try {
      if (tab === 'overview') setOverview(await get<Overview>('/overview'));
      if (tab === 'requests') {
        const params = new URLSearchParams({ limit: '400' });
        if (q.trim()) params.set('q', q.trim());
        if (status) params.set('status', status);
        if (onlyUsers) params.set('user', '1');
        setLog(await get(`/requests?${params}`));
      }
      if (tab === 'rooms') setRooms(await get<AdminRoom[]>('/rooms'));
      if (tab === 'announce') setAnns(await get<AdminAnnouncement[]>('/announcements'));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [tab, q, status, onlyUsers]);

  // Первая загрузка и смена фильтров (с небольшой задержкой на ввод)
  useEffect(() => {
    const id = window.setTimeout(load, q ? 300 : 0);
    return () => clearTimeout(id);
  }, [load, q]);

  useEffect(() => {
    if (!live) return;
    const id = window.setInterval(() => { if (document.visibilityState === 'visible') load(); }, REFRESH_MS);
    return () => clearInterval(id);
  }, [live, load]);

  const filterBy = (value: string) => {
    setQ(value);
    setTab('requests');
  };

  const closeRoom = async (room: AdminRoom) => {
    if (!window.confirm(fill(c.closeConfirm, { name: room.name }))) return;
    await fetch(`/api/admin/rooms/${room.id}/close`, { method: 'POST', credentials: 'include' });
    load();
  };

  const sendAnnouncement = async () => {
    if (!annText.trim() || annBusy) return;
    setAnnBusy(true);
    try {
      const res = await fetch('/api/admin/announcements', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: annTitle, message: annText, kind: annKind, color: previewColor, ttlHours: Number(annTtl) }),
      });
      if (!res.ok) throw new Error('load');
      setAnnTitle('');
      setAnnText('');
      setAnnSent(true);
      window.setTimeout(() => setAnnSent(false), 2500);
      load();
    } catch {
      setError('load');
    } finally {
      setAnnBusy(false);
    }
  };

  const deleteAnnouncement = async (id: string) => {
    if (!window.confirm(c.ann.delConfirm)) return;
    await fetch(`/api/admin/announcements/${id}`, { method: 'DELETE', credentials: 'include' });
    load();
  };

  const roomTotals = useMemo(() => rooms && ({
    rooms: rooms.length,
    people: rooms.reduce((s, r) => s + r.members.length, 0),
    present: rooms.reduce((s, r) => s + r.members.filter((m) => m.present).length, 0),
  }), [rooms]);

  const TABS: { id: Tab; Icon: typeof LuActivity }[] = [
    { id: 'overview', Icon: LuActivity },
    { id: 'requests', Icon: LuList },
    { id: 'rooms', Icon: LuDoorOpen },
    { id: 'announce', Icon: LuMegaphone },
  ];

  return (
    <div className="adminView">
      <header className="adminHeader">
        <div>
          <span className="adminBadge">{c.badge}</span>
          <h1 className="adminTitle">{c.title}</h1>
        </div>
        <div className="adminHeaderActions">
          <span className={`adminLive ${live ? 'isLive' : ''}`}>
            <span className="adminLiveDot" /> {live ? c.live : c.paused}
          </span>
          <button type="button" className="adminBtn" onClick={() => setLive((v) => !v)} aria-label={live ? 'pause' : 'resume'}>
            {live ? <LuPause /> : <LuPlay />}
          </button>
          <button type="button" className="adminBtn" onClick={load} aria-label="refresh"><LuRefreshCw /></button>
        </div>
      </header>

      <nav className="adminTabs" role="tablist">
        {TABS.map(({ id, Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={`adminTab ${tab === id ? 'isActive' : ''}`}
            onClick={() => setTab(id)}
          >
            <Icon /> {c.tabs[id]}
          </button>
        ))}
      </nav>

      {error && <p className="adminError">{error === 'forbidden' ? c.forbidden : c.loadError}</p>}

      {/* ───────────── Обзор ───────────── */}
      {tab === 'overview' && overview && (
        <div className="adminStack">
          <div className="adminKpis">
            {([
              ['requests5m', overview.requests5m],
              ['requests1h', overview.requests1h],
              ['uniqueIps1h', overview.uniqueIps1h],
              ['users1h', overview.users1h],
              ['errors1h', overview.errors1h],
              ['rateLimited1h', overview.rateLimited1h],
              ['avgMs1h', `${overview.avgMs1h} ms`],
              ['rooms', overview.rooms.active],
              ['roomPeople', `${overview.rooms.present} / ${overview.rooms.members}`],
            ] as const).map(([key, value]) => (
              <div className="adminKpi" key={key}>
                <span className="adminKpiLabel">{c.kpi[key]}</span>
                <span className="adminKpiValue">{typeof value === 'number' ? value.toLocaleString() : value}</span>
              </div>
            ))}
          </div>

          <section className="adminCard">
            <div className="adminCardHead">{c.chartTitle}</div>
            <MinuteChart data={overview.perMinute} tip={c.chartTip} />
          </section>

          <div className="adminGrid2">
            <section className="adminCard">
              <div className="adminCardHead">{c.topIps}</div>
              {overview.topIps.length === 0 ? <p className="adminEmpty">{c.none}</p> : (
                <ul className="adminTop">
                  {overview.topIps.map((ip) => (
                    <li key={ip.key}>
                      <button type="button" className="adminTopMain" onClick={() => filterBy(ip.key)}>
                        <span className="adminMono">{ip.key}</span>
                        <span className="adminSub">
                          {[ip.country, ip.user?.name || c.guest, ip.agent].filter(Boolean).join(' · ')}
                        </span>
                      </button>
                      <span className="adminTopCount">
                        {ip.count}
                        {ip.errors > 0 && <em>{fill(c.errorsShort, { n: ip.errors })}</em>}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="adminCard">
              <div className="adminCardHead">{c.topUsers}</div>
              {overview.topUsers.length === 0 ? <p className="adminEmpty">{c.none}</p> : (
                <ul className="adminTop">
                  {overview.topUsers.map((u) => (
                    <li key={u.key}>
                      <button type="button" className="adminTopMain" onClick={() => filterBy(u.key)}>
                        <span>{u.name}</span>
                        <span className="adminSub adminMono">{u.key} · {ago(u.last)}</span>
                      </button>
                      <span className="adminTopCount">{u.count}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="adminCard">
              <div className="adminCardHead">{c.topRoutes}</div>
              {overview.topRoutes.length === 0 ? <p className="adminEmpty">{c.none}</p> : (
                <ul className="adminTop">
                  {overview.topRoutes.map((r) => (
                    <li key={r.key}>
                      <span className="adminTopMain adminMono">{r.key}</span>
                      <span className="adminTopCount">
                        {r.count}
                        {r.errors > 0 && <em>{fill(c.errorsShort, { n: r.errors })}</em>}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="adminCard">
              <div className="adminCardHead">{c.countries}</div>
              {overview.countries.length === 0 ? <p className="adminEmpty">{c.none}</p> : (
                <ul className="adminTop">
                  {overview.countries.map((r) => (
                    <li key={r.key}>
                      <button type="button" className="adminTopMain" onClick={() => r.key !== '??' && filterBy(r.key)}>
                        <span className="adminMono">{r.key}</span>
                      </button>
                      <span className="adminTopCount">{r.count}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {overview.oldestAt && (
            <p className="adminFootNote">{fill(c.logInfo, { n: overview.logSize, since: dateTime(overview.oldestAt) })}</p>
          )}
        </div>
      )}

      {/* ───────────── Запросы ───────────── */}
      {tab === 'requests' && (
        <div className="adminStack">
          <div className="adminFilters">
            <label className="adminSearch">
              <LuSearch aria-hidden="true" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={c.searchPh} spellCheck={false} />
              {q && <button type="button" onClick={() => setQ('')} aria-label="clear"><LuX /></button>}
            </label>
            <div className="adminSegmented">
              {(['', '2xx', '4xx', '5xx'] as const).map((s) => (
                <button key={s || 'all'} type="button" className={status === s ? 'isActive' : ''} onClick={() => setStatus(s)}>
                  {s || c.all}
                </button>
              ))}
            </div>
            <button
              type="button"
              className={`adminToggle ${onlyUsers ? 'isActive' : ''}`}
              onClick={() => setOnlyUsers((v) => !v)}
              aria-pressed={onlyUsers}
            >
              {c.onlyUsers}
            </button>
          </div>

          <section className="adminCard adminTableCard">
            <div className="adminTableWrap">
              <table className="adminTable">
                <thead>
                  <tr>
                    <th>{c.cols.time}</th><th>{c.cols.req}</th><th>{c.cols.status}</th><th className="isNum">{c.cols.ms}</th>
                    <th>{c.cols.who}</th><th>{c.cols.ip}</th><th>{c.cols.where}</th><th>{c.cols.agent}</th>
                  </tr>
                </thead>
                <tbody>
                  {log?.items.map((e, i) => (
                    <tr key={`${e.at}-${i}`}>
                      <td className="adminMono adminDim">{time(e.at)}</td>
                      <td className="adminMono adminPath">
                        <span className={`adminMethod m-${e.method}`}>{e.method}</span> {e.path}
                      </td>
                      <td><span className={`adminStatus ${statusClass(e.status)}`}>{e.status}</span></td>
                      <td className="adminMono isNum adminDim">{e.ms}</td>
                      <td>
                        {e.user
                          ? <button type="button" className="adminCellLink" onClick={() => setQ(e.user!.steamId)}>{e.user.name}</button>
                          : <span className="adminDim">{c.guest}</span>}
                      </td>
                      <td><button type="button" className="adminCellLink adminMono" onClick={() => setQ(e.ip)}>{e.ip}</button></td>
                      <td className="adminMono">{e.country ?? '—'}</td>
                      <td className="adminDim">{e.agent}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {log && log.items.length === 0 && <p className="adminEmpty">{c.none}</p>}
            </div>
            {log && <div className="adminTableFoot">{fill(c.shown, { shown: log.items.length, total: log.total })}</div>}
          </section>
        </div>
      )}

      {/* ───────────── Комнаты ───────────── */}
      {tab === 'rooms' && rooms && (
        <div className="adminStack">
          {roomTotals && <p className="adminFootNote">{fill(c.roomsSummary, roomTotals)}</p>}
          {rooms.length === 0 ? (
            <section className="adminCard"><p className="adminEmpty">{c.roomsEmpty}</p></section>
          ) : (
            <div className="adminRooms">
              {rooms.map((r) => (
                <section className="adminCard adminRoom" key={r.id}>
                  <div className="adminRoomHead">
                    <div className="adminRoomTitle">
                      <span className="adminRoomName">{r.name}</span>
                      {r.locked && <LuLock className="adminRoomLock" aria-label="locked" />}
                    </div>
                    <button type="button" className="adminBtn isDanger" onClick={() => closeRoom(r)} title={c.close} aria-label={c.close}>
                      <LuTrash2 />
                    </button>
                  </div>
                  <div className="adminRoomMeta">
                    <span><em>{c.code}</em> <span className="adminMono">{r.code.slice(0, 4)}-{r.code.slice(4)}</span></span>
                    <span><em>{c.players}</em> {r.players}</span>
                    <span><em>{c.created}</em> {dateTime(r.createdAt)}</span>
                    <span><em>{c.activity}</em> {ago(r.lastActivity)}</span>
                  </div>
                  <ul className="adminRoomMembers">
                    {r.members.map((m) => (
                      <li key={m.steamId} title={m.steamId}>
                        <span className="adminMemberAvatar">
                          <PlayerAvatar src={m.avatar} alt={m.name} />
                          <span className={`adminPresence ${m.present ? 'isOn' : ''}`} />
                        </span>
                        <span className="adminMemberName">{m.name}</span>
                        {m.isOwner && <LuCrown className="adminCrown" />}
                        <span className="adminDim adminMono">{m.present ? c.present : ago(m.lastSeen)}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ───────────── Оповещения ───────────── */}
      {tab === 'announce' && (
        <div className="adminAnnGrid">
          <section className="adminCard adminAnnForm">
            <div className="adminCardHead">{c.ann.newTitle}</div>
            <div className="adminAnnBody">
              <input
                className="adminInput"
                value={annTitle}
                maxLength={60}
                onChange={(e) => setAnnTitle(e.target.value)}
                placeholder={c.ann.titlePh}
              />
              <div className="adminTextareaWrap">
                <textarea
                  className="adminInput adminTextarea"
                  value={annText}
                  maxLength={500}
                  rows={4}
                  onChange={(e) => setAnnText(e.target.value)}
                  placeholder={c.ann.textPh}
                />
                <span className="adminCharCount">{annText.length}/500</span>
              </div>

              <div className="adminAnnRow">
                <span className="adminAnnLabel">{c.ann.kind}</span>
                <div className="adminSegmented">
                  {(["info", "update", "alert"] as const).map((k) => (
                    <button key={k} type="button" className={annKind === k ? "isActive" : ""} onClick={() => { setAnnKind(k); setAnnColor(null); }}>
                      <span className="adminKindDot" style={{ background: NOTIF_META[k].color }} /> {c.ann.kinds[k]}
                    </button>
                  ))}
                </div>
              </div>
              <div className="adminAnnRow">
                <span className="adminAnnLabel">{c.ann.color}</span>
                <div className="adminSwatches">
                  {ANN_COLORS.map((col) => (
                    <button
                      key={col}
                      type="button"
                      className={`adminSwatch ${previewColor === col ? "isActive" : ""}`}
                      style={{ background: col }}
                      onClick={() => setAnnColor(col)}
                      aria-label={col}
                    />
                  ))}
                  <label className={`adminSwatch adminSwatchCustom ${!ANN_COLORS.includes(previewColor) ? "isActive" : ""}`} title={c.ann.custom}
                    style={!ANN_COLORS.includes(previewColor) ? { background: previewColor } : undefined}>
                    <input type="color" value={previewColor} onChange={(e) => setAnnColor(e.target.value)} aria-label={c.ann.custom} />
                  </label>
                </div>
              </div>
              <div className="adminAnnRow">
                <span className="adminAnnLabel">{c.ann.ttl}</span>
                <div className="adminSegmented">
                  {(["1", "24", "168", "720"] as const).map((h) => (
                    <button key={h} type="button" className={annTtl === h ? "isActive" : ""} onClick={() => setAnnTtl(h)}>
                      {c.ann.ttls[h]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="adminAnnPreviewLabel">{c.ann.preview}</div>
              <div className="adminAnnPreview">
                <span className="adminAnnPreviewDot" style={{ background: previewColor, boxShadow: `0 0 6px ${previewColor}` }} />
                <div>
                  <div className="adminAnnPreviewMeta">
                    <strong>{annTitle.trim() || "RustScout"}</strong>
                    <span>{lang === "ru" ? "только что" : "just now"}</span>
                  </div>
                  <p>
                    <span style={{ color: previewColor }}>
                      {NOTIF_META[annKind].glyph} {c.ann.kinds[annKind].toUpperCase()}
                    </span>{" "}
                    {annText.trim() || "…"}
                  </p>
                </div>
              </div>

              <button type="button" className="adminPrimary" disabled={!annText.trim() || annBusy} onClick={sendAnnouncement}>
                <LuSend /> {annSent ? c.ann.sent : c.ann.send}
              </button>
              <p className="adminAnnHow">{c.ann.how}</p>
            </div>
          </section>

          <section className="adminCard">
            <div className="adminCardHead">{c.ann.active}</div>
            {!anns || anns.length === 0 ? <p className="adminEmpty">{c.ann.empty}</p> : (
              <ul className="adminAnnList">
                {anns.map((a) => (
                  <li key={a.id}>
                    <span className="adminAnnPreviewDot" style={{ background: a.color ?? NOTIF_META[a.kind].color }} />
                    <div className="adminAnnItemMain">
                      <div className="adminAnnPreviewMeta">
                        <strong>{a.title}</strong>
                        <span>{c.ann.kinds[a.kind]}</span>
                      </div>
                      <p>{a.message}</p>
                      <div className="adminAnnItemFoot">
                        <span><LuEye /> {a.views} {c.ann.views}</span>
                        <span>{dateTime(a.createdAt)} → {a.expiresAt ? `${c.ann.expires} ${dateTime(a.expiresAt)}` : c.ann.noExpiry}</span>
                        {a.author && <span>{c.ann.by} {a.author.name}</span>}
                      </div>
                    </div>
                    <button type="button" className="adminBtn isDanger" onClick={() => deleteAnnouncement(a.id)} title={c.ann.del} aria-label={c.ann.del}>
                      <LuTrash2 />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
};

export default AdminPage;
