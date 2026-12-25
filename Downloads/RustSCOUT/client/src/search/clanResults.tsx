import { useEffect, useState } from 'react';
import { LuX, LuCheck, LuServer, LuPlus } from 'react-icons/lu';
import { useLang } from '../i18n/LanguageContext';
import './clanResults.css';

export interface ClanCandidate {
  bmId: string;
  name: string;
  serverId: string | null;
  serverName: string | null;
  isOnline: boolean;
}

// Результаты поиска по клановой приписке. Живёт только в комнатах «Сессии»:
// отмечаете нужных игроков — они уходят в общий список комнаты.
interface ClanResultsProps {
  tag: string;
  nonce: number;               // повторный поиск того же тега тоже перезапрашивает
  alreadyIn: Set<string>;      // bmId игроков, которые уже в комнате
  freeSlots: number;           // сколько ещё мест в общем списке
  busy: boolean;
  onAdd: (picked: ClanCandidate[]) => void;
  onClose: () => void;
}

const highlight = (name: string, tag: string) => {
  const pos = name.toLowerCase().indexOf(tag.toLowerCase());
  if (pos === -1) return name;
  return (
    <>
      {name.slice(0, pos)}
      <mark>{name.slice(pos, pos + tag.length)}</mark>
      {name.slice(pos + tag.length)}
    </>
  );
};

export const ClanResults = ({ tag, nonce, alreadyIn, freeSlots, busy, onAdd, onClose }: ClanResultsProps) => {
  const { t, tf } = useLang();
  const [items, setItems] = useState<ClanCandidate[]>([]);
  const [status, setStatus] = useState<'loading' | 'done' | 'error'>('loading');
  const [errorReason, setErrorReason] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [onlyOnline, setOnlyOnline] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading');
    setSelected(new Set());
    fetch(`/api/players/clan?tag=${encodeURIComponent(tag)}`, { signal: controller.signal })
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.success) throw new Error(json.reason || (res.status === 429 ? 'rate_limited' : 'search_failed'));
        setItems(json.data as ClanCandidate[]);
        setStatus('done');
      })
      .catch((err: Error) => {
        if (err.name === 'AbortError') return;
        setErrorReason(err.message);
        setStatus('error');
      });
    return () => controller.abort();
  }, [tag, nonce]);

  const visible = onlyOnline ? items.filter((i) => i.isOnline) : items;
  const selectable = visible.filter((i) => !alreadyIn.has(i.bmId));
  const picked = items.filter((i) => selected.has(i.bmId) && !alreadyIn.has(i.bmId));
  const onlineCount = items.filter((i) => i.isOnline).length;
  const tooMany = picked.length > freeSlots;

  const toggle = (bmId: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(bmId)) next.delete(bmId);
      else next.add(bmId);
      return next;
    });

  const allSelected = selectable.length > 0 && selectable.every((i) => selected.has(i.bmId));
  const toggleAll = () =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (allSelected) selectable.forEach((i) => next.delete(i.bmId));
      else selectable.forEach((i) => next.add(i.bmId));
      return next;
    });

  return (
    <section className="clanPanel" aria-live="polite">
      <header className="clanHead">
        <div className="clanHeadTitle">
          <span className="clanTag">{tag}</span>
          {status === 'done' && (
            <span className="clanCounts">
              {t('clan.found', { n: items.length })} · <em>{t('clan.onlineCount', { n: onlineCount })}</em>
            </span>
          )}
        </div>
        <button type="button" className="clanIconBtn" onClick={onClose} aria-label={t('clan.close')}>
          <LuX />
        </button>
      </header>

      {status === 'loading' && (
        <div className="clanList">
          {Array.from({ length: 4 }).map((_, i) => <div className="clanRow isSkeleton" key={i} />)}
        </div>
      )}

      {status === 'error' && <p className="clanEmpty">{tf(`errors.${errorReason}`, t('clan.error'))}</p>}

      {status === 'done' && items.length === 0 && <p className="clanEmpty">{t('clan.empty', { tag })}</p>}

      {status === 'done' && items.length > 0 && (
        <>
          <div className="clanToolbar">
            <button type="button" className="clanLinkBtn" onClick={toggleAll} disabled={selectable.length === 0}>
              {allSelected ? t('clan.unselectAll') : t('clan.selectAll')}
            </button>
            <label className="clanSwitch">
              <input type="checkbox" checked={onlyOnline} onChange={(e) => setOnlyOnline(e.target.checked)} />
              <span className="clanSwitchTrack" />
              {t('clan.onlyOnline')}
            </label>
          </div>

          <ul className="clanList">
            {visible.map((p) => {
              const inRoom = alreadyIn.has(p.bmId);
              const checked = selected.has(p.bmId);
              return (
                <li key={p.bmId}>
                  <button
                    type="button"
                    className={`clanRow ${checked ? 'isChecked' : ''}`}
                    disabled={inRoom}
                    onClick={() => toggle(p.bmId)}
                    aria-pressed={checked}
                  >
                    <span className="clanCheck">{(checked || inRoom) && <LuCheck />}</span>
                    <span className={`clanDot ${p.isOnline ? 'isOnline' : ''}`} />
                    <span className="clanName">{highlight(p.name, tag)}</span>
                    <span className="clanServer">
                      {inRoom ? t('clan.inRoom') : (
                        <>
                          <LuServer aria-hidden="true" />
                          {p.serverName ?? t('search.unknownServer', { id: p.serverId ?? '?' })}
                        </>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          <footer className="clanFoot">
            <span className={`clanSlots ${tooMany ? 'isOver' : ''}`}>
              {t('clan.slots', { picked: picked.length, free: freeSlots })}
            </span>
            <div className="clanFootActions">
              <button
                type="button"
                className="clanPrimaryBtn"
                disabled={picked.length === 0 || tooMany || busy}
                onClick={() => { onAdd(picked); setSelected(new Set()); }}
              >
                <LuPlus /> {busy ? t('clan.adding') : t('clan.addToRoom', { n: picked.length })}
              </button>
            </div>
          </footer>
        </>
      )}
    </section>
  );
};

export default ClanResults;
