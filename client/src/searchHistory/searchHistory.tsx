import { useMemo, useState } from 'react';
import { LuHistory, LuRotateCw, LuSearch, LuX } from 'react-icons/lu';
import type { SearchMode } from '../search/searchModes';
import { PlayerAvatar } from '../playerAvatar/playerAvatar';
import { useLang } from '../i18n/LanguageContext';
import './searchHistory.css';

export interface SearchHistoryItem {
  id: string;
  mode: SearchMode;
  query: string;              // что вводили: SteamID, BM ID или ник
  bmId?: string | null;       // для повтора поиска по нику — ищем сразу по BM ID
  serverId?: string | null;   // для повтора Steam-поиска — сервер, который выбирали
  serverName: string | null;
  found: boolean;
  playerName: string | null;  // имя найденного игрока
  avatar: string | null;
  searchedAt: number;         // ms
}

interface SearchHistoryProps {
  isLoggedIn?: boolean;
  items: SearchHistoryItem[];
  onRepeat: (item: SearchHistoryItem) => void;
  onRemove: (id: string) => void;
  onClear: () => void;
  // full — профиль: вся история (до 100), поиск, фильтры и разбивка по дням
  variant?: 'compact' | 'full';
  limit?: number;
}

type FoundFilter = 'all' | 'found' | 'notFound';

const dayKey = (ms: number) => new Date(ms).toDateString();

export const SearchHistory = ({ isLoggedIn = false, items, onRepeat, onRemove, onClear, variant = 'compact', limit }: SearchHistoryProps) => {
  const { t, lang } = useLang();
  const full = variant === 'full';
  const [q, setQ] = useState('');
  const [found, setFound] = useState<FoundFilter>('all');

  const visible = useMemo(() => {
    if (!full) return items;
    const needle = q.trim().toLowerCase();
    return items.filter((it) =>
      (found === 'all' || (found === 'found') === it.found)
      && (!needle || it.query.toLowerCase().includes(needle)
        || (it.playerName ?? '').toLowerCase().includes(needle)
        || (it.serverName ?? '').toLowerCase().includes(needle)));
  }, [items, full, q, found]);

  const dayLabel = (ms: number) => {
    const today = new Date();
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    if (dayKey(ms) === today.toDateString()) return t('searchHistory.today');
    if (dayKey(ms) === yesterday.toDateString()) return t('searchHistory.yesterday');
    return new Date(ms).toLocaleDateString(lang === 'ru' ? 'ru-RU' : 'en-US', { day: 'numeric', month: 'long', year: 'numeric' });
  };

  // bm/steam уже на английском, не завязаны на язык — только 'ник' переводится.
  const modeLabel: Record<SearchMode, string> = { bm: 'BM', steam: 'STEAM', nick: t('searchHistory.modeNick'), clan: t('searchHistory.modeClan') };

  const timeAgo = (ms: number) => {
    const min = Math.round((Date.now() - ms) / 60_000);
    if (min < 1) return t('time.justNow');
    if (min < 60) return t('time.minAgo', { n: min });
    const h = Math.round(min / 60);
    if (h < 24) return t('time.hourAgo', { n: h });
    return t('time.dayAgo', { n: Math.round(h / 24) });
  };

  return (
    <section className={`historyWrapper ${full ? 'isFull' : ''}`}>
      <div className="history">
        <header className="historyHeader">
          <span className="historyTitle">
            <LuHistory /> {t('searchHistory.title')}
            <span className="historyCount">{full && limit ? `${items.length} / ${limit}` : items.length}</span>
          </span>
          <button type="button" className="historyClearBtn" disabled={items.length === 0} onClick={onClear}>
            {t('searchHistory.clear')}
          </button>
        </header>

        {full && items.length > 0 && (
          <div className="historyFilters">
            <label className="historySearch">
              <LuSearch aria-hidden="true" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('searchHistory.filterPh')} spellCheck={false} />
              {q && <button type="button" onClick={() => setQ('')} aria-label="clear"><LuX /></button>}
            </label>
            <div className="historySegmented">
              {(['all', 'found', 'notFound'] as const).map((f) => (
                <button key={f} type="button" className={found === f ? 'isActive' : ''} onClick={() => setFound(f)}>
                  {t(`searchHistory.filter_${f}`)}
                </button>
              ))}
            </div>
          </div>
        )}

        {items.length === 0 ? (
          <div className="historyEmpty">
            <p>{t('searchHistory.emptyHint')}</p>
          </div>
        ) : visible.length === 0 ? (
          <div className="historyEmpty">
            <p>{t('searchHistory.noMatches')}</p>
          </div>
        ) : (
          <ul className="historyList">
            {visible.map((item, i) => (
              <li key={item.id} className="historyEntry">
              {full && (i === 0 || dayKey(visible[i - 1].searchedAt) !== dayKey(item.searchedAt)) && (
                <div className="historyDay">{dayLabel(item.searchedAt)}</div>
              )}
              <div className={`historyRow ${item.found ? '' : 'notFound'}`}>
                <div className="historyAvatar">
                  <PlayerAvatar src={item.avatar} />
                </div>

                <div className="historyMain">
                  <span className="historyName">{item.playerName ?? t('searchHistory.notFoundName')}</span>
                  <span className="historyQuery">
                    <span className={`historyMode mode-${item.mode}`}>{modeLabel[item.mode]}</span>
                    <code>{item.query}</code>
                  </span>
                </div>

                <span className="historyServer" title={item.serverName ?? undefined}>
                  {item.serverName ?? '—'}
                </span>

                <span className={`historyStatus ${item.found ? 'ok' : 'fail'}`}>
                  {item.found ? t('searchHistory.statusFound') : t('searchHistory.statusNotFound')}
                </span>

                <span className="historyTime">{timeAgo(item.searchedAt)}</span>

                <div className="historyActions">
                  <button type="button" className="historyIconBtn" title={t('searchHistory.repeatSearchTitle')} onClick={() => onRepeat(item)}>
                    <LuRotateCw />
                  </button>
                  <button type="button" className="historyIconBtn danger" title={t('searchHistory.removeTitle')} onClick={() => onRemove(item.id)}>
                    <LuX />
                  </button>
                </div>
              </div>
              </li>
            ))}
          </ul>
        )}

        {!isLoggedIn && (
          <p className="historyHint">
            {t('searchHistory.guestHint')}
          </p>
        )}
      </div>
    </section>
  );
};
