import { TextMotion } from './TextMotion';
import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { keyboardInput } from './motion';
import './choice-select.css';

export function CalendarMonthPicker({ date, onChange }: { date: Date; onChange: (date: Date) => void }) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(date.getFullYear());
  const label = date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event.type === 'scroll' && event.target instanceof Node && panel.current?.contains(event.target)) return;
      panel.current?.hidePopover();
    };
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => { window.removeEventListener('resize', close); window.removeEventListener('scroll', close, true); };
  }, [open]);
  function place() {
    const bounds = trigger.current?.getBoundingClientRect();
    const menu = panel.current;
    if (!bounds || !menu) return;
    const zoom = Number(getComputedStyle(document.documentElement).zoom) || 1;
    menu.style.maxHeight = `${Math.max(0, innerHeight / zoom - 24)}px`;
    menu.style.left = `${Math.max(12, Math.min(bounds.left / zoom, innerWidth / zoom - menu.offsetWidth - 12))}px`;
    menu.style.top = `${Math.max(12, Math.min(bounds.bottom / zoom + 6, innerHeight / zoom - menu.offsetHeight - 12))}px`;
  }
  return <>
    <button ref={trigger} className="calendar-month-trigger" popoverTarget={id} aria-haspopup="dialog" aria-expanded={open} aria-controls={id} aria-label={`Choose month, ${label}`}>
      <span aria-live="polite"><TextMotion>{label}</TextMotion></span><ChevronDown size={14} aria-hidden="true" />
    </button>
    <div ref={panel} id={id} popover="auto" role="dialog" aria-label="Choose month and year" className="choice-menu calendar-month-picker"
      onBeforeToggle={event => {
        if (event.newState !== 'open') return;
        setYear(date.getFullYear());
        event.currentTarget.dataset.instant = String(keyboardInput());
        event.currentTarget.dataset.positioned = 'false';
        queueMicrotask(() => { place(); if (panel.current) panel.current.dataset.positioned = 'true'; });
      }}
      onToggle={event => {
        const expanded = event.newState === 'open'; setOpen(expanded);
        if (expanded) { place(); panel.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true }); }
      }}>
      <div className="calendar-picker-year"><button className="icon-button" aria-label="Previous year" disabled={year <= 1970} onClick={() => setYear(year - 1)}><ChevronLeft size={17} /></button><span aria-live="polite"><TextMotion kind="number">{year}</TextMotion></span><button className="icon-button" aria-label="Next year" disabled={year >= 2037} onClick={() => setYear(year + 1)}><ChevronRight size={17} /></button></div>
      <div className="calendar-picker-months" onKeyDown={event => {
        const offset = new Map([['ArrowLeft', -1], ['ArrowRight', 1], ['ArrowUp', -3], ['ArrowDown', 3]]).get(event.key);
        if (!offset) return;
        event.preventDefault();
        const buttons = Array.from(event.currentTarget.querySelectorAll('button'));
        buttons[(buttons.findIndex(button => button === document.activeElement) + offset + 12) % 12]?.focus();
      }}>{Array.from({ length: 12 }, (_, month) => <button key={month} aria-pressed={month === date.getMonth() && year === date.getFullYear()} onClick={() => {
        onChange(new Date(year, month, 1)); panel.current?.hidePopover(); trigger.current?.focus();
      }}>{new Date(year, month, 1).toLocaleDateString(undefined, { month: 'short' })}</button>)}</div>
    </div>
  </>;
}
