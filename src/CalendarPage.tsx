import { TextMotion } from './TextMotion';
import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, List } from 'lucide-react';
import { useAccount } from './AccountContext';
import { usePreferences } from './PreferencesContext';
import { Link } from './navigation';
import { apiRequest } from './api';
import { calendarIds, calendarExcludedIds, calendarMonth, sameDay } from './calendar';
import type { AiringEntry } from '../shared/calendar';
import './calendar.css';
import { CalendarMonthPicker } from './CalendarMonthPicker';

export function CalendarPage() {
  const { library, loading: accountLoading } = useAccount();
  const { preferences } = usePreferences();
  const [date, setDate] = useState(() => new Date());
  const [selected, setSelected] = useState<Date | null>(null);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ key: string; entries: AiringEntry[] } | null>(null);
  const [error, setError] = useState('');
  const days = useMemo(() => calendarMonth(date), [date]);
  const ids = JSON.stringify(calendarIds(library));
  const excludedIds = JSON.stringify(calendarExcludedIds(library));
  const last = days[days.length - 1];
  const start = days[0].getTime() / 1000, end = new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1).getTime() / 1000;
  const key = `${ids}:${excludedIds}:${start}:${end}`;
  const hasTitles = ids !== '[]';
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    if (!hasTitles) return () => controller.abort();
    const candidates: number[] = JSON.parse(ids);
    void (async () => {
      const entries: AiringEntry[] = [];
      for (let offset = 0; offset < candidates.length; offset += 100) {
        const body = await apiRequest<{ entries: AiringEntry[] }>('/calendar', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
          body: JSON.stringify({ ids: candidates.slice(offset, offset + 100), excludedIds: JSON.parse(excludedIds), start, end }),
        });
        entries.push(...body.entries);
      }
      if (!controller.signal.aborted) setResult({ key, entries: [...new Map(entries.map(entry => [entry.id, entry])).values()].sort((a, b) => a.airingAt - b.airingAt || a.id - b.id) });
    })().catch(() => { if (!controller.signal.aborted) setError('Airing schedule unavailable.'); });
    return () => controller.abort();
  }, [ids, excludedIds, start, end, key, hasTitles, retry]);
  const pending = accountLoading || (hasTitles && result?.key !== key && !error);
  const entries = hasTitles && result?.key === key ? result.entries : [];
  const today = new Date();
  const month = date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

  const monthEntries = entries.filter(entry => new Date(entry.airingAt * 1000).getMonth() === date.getMonth());
  const agenda = selected ? entries.filter(entry => sameDay(new Date(entry.airingAt * 1000), selected)) : monthEntries;
  const agendaDays = days.filter(day => agenda.some(entry => sameDay(new Date(entry.airingAt * 1000), day)));
  const EntryHeading = selected ? 'h2' : 'h3';
  const fullDate = (day: Date) => day.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  function moveMonth(direction: number) {
    setDate(new Date(date.getFullYear(), date.getMonth() + direction, 1));
    setSelected(null);
  }
  function goToday() { const now = new Date(); setDate(now); setSelected(now); }
  return <div className="content-wrap page-content calendar-page">
    <div className="calendar-layout">
      <aside className="calendar-sidebar">
      <section className="calendar-month" aria-label="Monthly airing schedule" aria-busy={pending}>
        <header className="calendar-month-header">
          <CalendarMonthPicker date={date} onChange={next => { setDate(next); setSelected(null); }} />
        </header>
          <div className="calendar-month-controls">
            <button className="icon-button" aria-label="Previous month" onClick={() => moveMonth(-1)}><ChevronLeft size={18} /></button>
            <button className="calendar-today" onClick={goToday}>Today</button>
            <button className="icon-button" aria-label="Next month" onClick={() => moveMonth(1)}><ChevronRight size={18} /></button>
          </div>
        <div className="calendar-weekdays" aria-hidden="true">{days.slice(0, 7).map(day => <span key={day.getDay()}>{day.toLocaleDateString(undefined, { weekday: 'short' })}</span>)}</div>
        <div className="calendar-month-grid" key={`${date.getFullYear()}-${date.getMonth()}`}>
          {days.map(day => {
            const daily = entries.filter(entry => sameDay(new Date(entry.airingAt * 1000), day));
            const inMonth = day.getMonth() === date.getMonth();
            return <button key={day.getTime()} type="button"
              className={`calendar-date${!inMonth ? ' is-outside' : ''}${sameDay(day, today) ? ' is-today' : ''}${selected && sameDay(day, selected) ? ' is-selected' : ''}`}
              aria-label={`${fullDate(day)}${daily.length ? `, ${daily.length} ${daily.length === 1 ? 'episode' : 'episodes'}` : ''}`}
              tabIndex={sameDay(day, selected ?? (days.some(item => sameDay(item, today)) ? today : new Date(date.getFullYear(), date.getMonth(), 1))) ? 0 : -1}
              aria-pressed={Boolean(selected && sameDay(day, selected))}
              aria-current={sameDay(day, today) ? 'date' : undefined}
              onKeyDown={event => {
                const offset = new Map([['ArrowLeft', -1], ['ArrowRight', 1], ['ArrowUp', -7], ['ArrowDown', 7]]).get(event.key);
                if (!offset) return;
                event.preventDefault();
                const buttons = event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('button');
                const index = buttons ? Array.from(buttons).indexOf(event.currentTarget) : -1;
                buttons?.[index + offset]?.focus();
              }}
              onClick={() => { setSelected(day); if (!inMonth) setDate(day); }}>
              <span className="calendar-date-number">{day.getDate()}</span>
              {daily.length > 0 && <span className="calendar-date-dot" aria-hidden="true" />}
            </button>;
          })}
        </div>
      </section>
      <button className={`calendar-all${!selected ? ' is-active' : ''}`} aria-pressed={!selected} onClick={() => setSelected(null)}><List size={17} aria-hidden="true" /><span>All episodes</span>{!pending && !error && <span className="calendar-count"><TextMotion kind="number">{monthEntries.length}</TextMotion></span>}</button>
      </aside>
      <section className="calendar-agenda" aria-labelledby="calendar-agenda-title" aria-busy={pending}>
        <header className="calendar-agenda-header"><h1 id="calendar-agenda-title"><TextMotion>{selected ? selected.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }) : month}</TextMotion></h1></header>
        <div className="calendar-agenda-body" key={`${key}:${selected?.getTime() ?? 'all'}:${pending}`}>
        {pending ? <p className="calendar-status" role="status">Loading schedule…</p> : error ? <div className="calendar-error" role="alert"><p>{error}</p><button className="button secondary" onClick={() => setRetry(value => value + 1)}>Retry</button></div> : !hasTitles ? <div className="calendar-empty"><CalendarDays size={30} strokeWidth={1.3} aria-hidden="true" /><h2>No completed or planned anime</h2><Link className="button secondary" to="/list">My List</Link></div> : !agenda.length ? <div className="calendar-empty"><CalendarDays size={30} strokeWidth={1.3} aria-hidden="true" /><p role="status">{selected ? 'No episodes on this day' : 'No episodes this month'}</p>{selected && <button className="button secondary" onClick={() => setSelected(null)}>All episodes</button>}</div> : agendaDays.map(day => <div className="calendar-agenda-day" key={day.getTime()}>
          {!selected && <h2 className={`calendar-agenda-date${sameDay(day, today) ? ' is-today' : ''}`}>{day.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}</h2>}
          <div className="calendar-day-entries">{agenda.filter(entry => sameDay(new Date(entry.airingAt * 1000), day)).map(entry => <Link key={entry.id} to={`/anime/${entry.anime.id}`} className="calendar-entry">
            <div className="calendar-cover">{entry.anime.cover && <img src={entry.anime.cover} alt="" loading="lazy" width="160" height="240" onError={event => { event.currentTarget.style.visibility = 'hidden'; }} />}</div>
            <div className="calendar-entry-details"><EntryHeading>{preferences.titleLanguage === 'romaji' ? entry.anime.romaji : entry.anime.title}</EntryHeading><span className="calendar-entry-episode">Episode {entry.episode}</span><time className="calendar-entry-time" dateTime={new Date(entry.airingAt * 1000).toISOString()}>{new Date(entry.airingAt * 1000).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</time></div>
            <ChevronRight className="calendar-entry-chevron" size={16} aria-hidden="true" />
          </Link>)}</div>
        </div>)}
        </div>
      </section>
    </div>
  </div>;
}
