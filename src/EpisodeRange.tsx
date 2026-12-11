import { TextMotion } from './TextMotion';
﻿import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { keyboardInput } from './motion';

export function EpisodeRange({ episodes, page, change, jump }: { episodes: number[]; page: number; change: (page: number) => void; jump: (episode: number) => void }) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  function placePopover() {
    const bounds = trigger.current?.getBoundingClientRect();
    const surface = panel.current;
    if (!bounds || !surface) return;
    const zoom = Number(getComputedStyle(document.documentElement).zoom) || 1;
    const width = innerWidth / zoom, height = innerHeight / zoom;
    const bottom = bounds.bottom / zoom, top = bounds.top / zoom;
    surface.style.width = `${Math.min(280, width - 32)}px`;
    const below = height - bottom - 24, above = top - 24;
    const upwards = below < Math.min(surface.scrollHeight, 320) && above > below;
    const available = Math.max(0, upwards ? above : below);
    surface.style.maxHeight = `${available}px`;
    surface.style.top = `${upwards ? Math.max(16, top - Math.min(surface.scrollHeight, available) - 8) : bottom + 8}px`;
    surface.style.left = `${Math.max(16, Math.min(bounds.right / zoom - surface.offsetWidth, width - surface.offsetWidth - 16))}px`;
    surface.style.transformOrigin = upwards ? 'right bottom' : 'right top';
  }
  useEffect(() => {
    if (!open) return;
    window.addEventListener('resize', placePopover);
    return () => { window.removeEventListener('resize', placePopover); };
  }, [open]);
  const pages = Math.ceil(episodes.length / 24);
  const label = (index: number) => `${episodes[index * 24]}–${episodes[Math.min(episodes.length, (index + 1) * 24) - 1]}`;
  function close() { panel.current?.hidePopover(); trigger.current?.focus(); }
  return <div className="episode-range-toolbar">
    <div className="episode-range-controls">
      <button className="icon-button" aria-label="Previous episode range" disabled={page === 0} onClick={() => change(page - 1)}><ChevronLeft size={16} aria-hidden="true" /></button>
      <button ref={trigger} className="episode-range-trigger" aria-label={`Episode range: ${label(page)}`} aria-haspopup="dialog" aria-expanded={open} aria-controls={id} popoverTarget={id}><span><TextMotion kind="number">{label(page)}</TextMotion></span><ChevronDown size={14} aria-hidden="true" /></button>
      <button className="icon-button" aria-label="Next episode range" disabled={page >= pages - 1} onClick={() => change(page + 1)}><ChevronRight size={16} aria-hidden="true" /></button>
      <div ref={panel} id={id} className="episode-range-popover" popover="auto" role="dialog" aria-label="Choose episode range"
        onBeforeToggle={event => {
          event.currentTarget.dataset.instant = String(keyboardInput());
          if (event.newState !== 'open' || !panel.current) return;
          const surface = event.currentTarget;
          surface.dataset.positioned = 'false';
          queueMicrotask(() => { if (surface.matches(':popover-open')) { placePopover(); surface.dataset.positioned = 'true'; } });
        }} onToggle={event => {
          const expanded = event.newState === 'open'; setOpen(expanded);
          if (expanded) {
            placePopover();
            event.currentTarget.dataset.positioned = 'true';
            panel.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
            input.current?.focus({ preventScroll: true });
          }
        }}>
        <form className="episode-jump" onSubmit={event => {
          event.preventDefault();
          const field = input.current;
          if (!field) return;
          const episode = Number(field.value);
          if (!episodes.includes(episode)) { field.setCustomValidity('Enter an available episode number.'); field.reportValidity(); return; }
          panel.current?.hidePopover();
          jump(episode);
        }}>
          <label className="sr-only" htmlFor={`${id}-jump`}>Jump to episode</label>
          <input ref={input} id={`${id}-jump`} type="text" inputMode="numeric" pattern="[0-9]+" required placeholder="Jump to episode…" onInput={event => event.currentTarget.setCustomValidity('')} />
          <button type="submit">Go</button>
        </form>
        <div className="episode-range-options" role="group" aria-label="Episode ranges">{Array.from({ length: pages }, (_, index) => <button key={index} aria-pressed={page === index} onClick={() => { change(index); close(); }}>{label(index)}</button>)}</div>
      </div>
    </div>
  </div>;
}
