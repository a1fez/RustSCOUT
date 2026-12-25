// Активность игрока за 30 дней: сводка + календарь месяца (цвета — как у тепловой
// карты за 7 дней) + тепловая карта по часам для выбранного дня или периода.
//
// Выбор: клик по дню — один день; протянуть мышкой (или Shift+клик) — период;
// клик по метке недели слева — вся неделя. Максимум MAX_RANGE дней.
import React, { useEffect, useMemo, useState } from 'react';
import type { ActivityDay } from './player';
import { ActivityHeatmap } from './activityHeatmap';
import { useLang } from '../i18n/LanguageContext';
import './activityHeatmap.css';
import './activityMonth.css';

interface ActivityMonthProps {
  days: ActivityDay[]; // по возрастанию даты, обычно 30 штук
}

const MAX_RANGE = 14;

const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
const parseDay = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const hours = (min: number) => (min / 60).toFixed(min >= 600 ? 0 : 1);

// Яркость дня — по часам в игре; ступени те же lvl0..lvl4, что у тепловой карты
const dayLevel = (min: number) => {
  if (min <= 0) return 0;
  if (min < 60) return 1;
  if (min < 180) return 2;
  if (min < 360) return 3;
  return 4;
};

// Понедельник = 0 … воскресенье = 6
const mondayIndex = (d: Date) => (d.getDay() + 6) % 7;

export const ActivityMonth: React.FC<ActivityMonthProps> = ({ days }) => {
  const { t, lang } = useLang();
  const locale = lang === 'ru' ? 'ru-RU' : 'en-US';
  const WEEKDAYS_MON = [1, 2, 3, 4, 5, 6, 0].map((d) => t(`activityHeatmap.weekday${d}`));

  // Выбранный период — индексы в days (включительно). По умолчанию последние 7 дней.
  const [range, setRange] = useState<[number, number]>(() => [Math.max(0, days.length - 7), days.length - 1]);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);

  // Отпустили мышь где угодно — протягивание закончено
  useEffect(() => {
    if (dragFrom === null) return;
    const up = () => setDragFrom(null);
    window.addEventListener('mouseup', up);
    return () => window.removeEventListener('mouseup', up);
  }, [dragFrom]);

  const stats = useMemo(() => {
    const perDay = days.map((d) => d.hours.reduce((a, b) => a + (b || 0), 0));
    const total = perDay.reduce((a, b) => a + b, 0);
    const activeDays = perDay.filter((m) => m > 0).length;
    const hourDays = Array.from({ length: 24 }, (_, h) => days.filter((d) => (d.hours[h] || 0) > 0).length);
    let bestStart = -1;
    let bestSum = 0;
    for (let h = 0; h < 24; h++) {
      const sum = hourDays[h] + hourDays[(h + 1) % 24] + hourDays[(h + 2) % 24];
      if (sum > bestSum) { bestSum = sum; bestStart = h; }
    }
    return {
      perDay, total, activeDays,
      avgActive: activeDays ? total / activeDays : 0,
      window: bestStart >= 0 ? `${pad(bestStart)}:00–${pad((bestStart + 3) % 24)}:00` : '—',
    };
  }, [days]);

  // Календарь: недели с понедельника; клетки вне периода — пустые
  const weeks = useMemo(() => {
    if (days.length === 0) return [] as (number | null)[][];
    const lead = mondayIndex(parseDay(days[0].date));
    const cells: (number | null)[] = [...Array(lead).fill(null), ...days.map((_, i) => i)];
    while (cells.length % 7) cells.push(null);
    const out: (number | null)[][] = [];
    for (let i = 0; i < cells.length; i += 7) out.push(cells.slice(i, i + 7));
    return out;
  }, [days]);

  const clampRange = (a: number, b: number): [number, number] => {
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    // Слишком длинный период — оставляем последние MAX_RANGE дней в сторону протягивания
    if (hi - lo + 1 > MAX_RANGE) return b >= a ? [hi - MAX_RANGE + 1, hi] : [lo, lo + MAX_RANGE - 1];
    return [lo, hi];
  };

  const onCellDown = (i: number, e: React.MouseEvent) => {
    e.preventDefault(); // без выделения текста при протягивании
    if (e.shiftKey) {
      setRange(clampRange(range[0], i));
      return;
    }
    setDragFrom(i);
    setRange([i, i]);
  };

  const onCellEnter = (i: number) => {
    setHover(i);
    if (dragFrom !== null) setRange(clampRange(dragFrom, i));
  };

  const selectWeek = (week: (number | null)[]) => {
    const idx = week.filter((x): x is number => x !== null);
    if (idx.length) setRange([idx[0], idx[idx.length - 1]]);
  };

  const fmtShort = (i: number) =>
    parseDay(days[i].date).toLocaleDateString(locale, { day: 'numeric', month: 'short' });
  const fmtLong = (i: number) =>
    parseDay(days[i].date).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' });

  const selected = days.slice(range[0], range[1] + 1);
  const rangeLabel = range[0] === range[1]
    ? fmtLong(range[0])
    : `${fmtShort(range[0])} — ${fmtShort(range[1])}`;
  const rangeMinutes = stats.perDay.slice(range[0], range[1] + 1).reduce((a, b) => a + b, 0);

  if (stats.total === 0) {
    return <p className="emptyText">{t('activityMonth.empty')}</p>;
  }

  return (
    <div className="activityMonth">
      <div className="amStats">
        <div className="amStat">
          <span className="amStatLabel">{t('activityMonth.total')}</span>
          <span className="amStatValue">{t('playerModal.hoursShort', { n: hours(stats.total) })}</span>
        </div>
        <div className="amStat">
          <span className="amStatLabel">{t('activityMonth.activeDays')}</span>
          <span className="amStatValue">{stats.activeDays}<small> / {days.length}</small></span>
        </div>
        <div className="amStat">
          <span className="amStatLabel">{t('activityMonth.perActiveDay')}</span>
          <span className="amStatValue">{t('playerModal.hoursShort', { n: hours(stats.avgActive) })}</span>
        </div>
        <div className="amStat">
          <span className="amStatLabel">{t('activityMonth.usualTime')}</span>
          <span className="amStatValue">{stats.window}</span>
        </div>
      </div>

      {/* Календарь месяца */}
      <section className="amBlock">
        <div className="amBlockHead">
          <span>{t('activityMonth.calendar')}</span>
          <span className="amAxisNote">{t('activityMonth.calendarHint', { n: MAX_RANGE })}</span>
        </div>

        <div className="amCal" onMouseLeave={() => setHover(null)}>
          <span />
          {WEEKDAYS_MON.map((w, i) => (
            <span key={w} className={`amCalWeekday ${i >= 5 ? 'isWeekend' : ''}`}>{w}</span>
          ))}

          {weeks.map((week, wi) => (
            <React.Fragment key={wi}>
              <button
                type="button"
                className="amWeekBtn"
                onClick={() => selectWeek(week)}
                title={t('activityMonth.selectWeek')}
              >
                {t('activityMonth.weekShort', { n: wi + 1 })}
              </button>
              {week.map((idx, ci) => {
                if (idx === null) return <span key={ci} className="amCell isBlank" />;
                const date = parseDay(days[idx].date);
                const inRange = idx >= range[0] && idx <= range[1];
                const isToday = idx === days.length - 1;
                return (
                  <button
                    key={ci}
                    type="button"
                    className={[
                      'amCell', `lvl${dayLevel(stats.perDay[idx])}`,
                      inRange ? 'isSelected' : '',
                      inRange && idx === range[0] ? 'isStart' : '',
                      inRange && idx === range[1] ? 'isEnd' : '',
                      isToday ? 'isToday' : '',
                    ].join(' ')}
                    onMouseDown={(e) => onCellDown(idx, e)}
                    onMouseEnter={() => onCellEnter(idx)}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setRange([idx, idx]); } }}
                    aria-pressed={inRange}
                    aria-label={`${fmtLong(idx)}: ${stats.perDay[idx] > 0 ? t('activityMonth.dayPlayed', { h: hours(stats.perDay[idx]) }) : t('activityMonth.dayOff')}`}
                  >
                    <span className="amCellNum">{date.getDate()}</span>
                  </button>
                );
              })}
            </React.Fragment>
          ))}
        </div>

        <div className="activityFooter amCalFooter">
          <p className="activityReadout">
            {hover !== null
              ? `${fmtLong(hover)} — ${stats.perDay[hover] > 0
                  ? t('activityMonth.dayPlayed', { h: hours(stats.perDay[hover]) })
                  : t('activityMonth.dayOff')}`
              : t('activityMonth.hint')}
          </p>
          <div className="activityLegend" title={t('activityMonth.legendTitle')}>
            <span>{t('activityHeatmap.less')}</span>
            {[0, 1, 2, 3, 4].map((l) => <span key={l} className={`activityLegendTick lvl${l}`} />)}
            <span>{t('activityHeatmap.more')}</span>
          </div>
        </div>
      </section>

      {/* Тепловая карта выбранного периода */}
      <section className="amBlock">
        <div className="amBlockHead">
          <span>{rangeLabel}</span>
          <span className="amAxisNote">
            {t('activityMonth.rangeSummary', { d: selected.length, h: hours(rangeMinutes) })}
          </span>
        </div>
        <ActivityHeatmap days={selected} totalLabel={t('activityMonth.rangeTotal')} />
      </section>
    </div>
  );
};
