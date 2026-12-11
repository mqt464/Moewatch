import { TextMotion } from '../TextMotion';
import { useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';

export function PlayerChoice<T extends string>({ label, value, options, disabled, onChange }: { label: string; value: T; options: { value: T; label: string; icon?: string; disabled?: boolean }[]; disabled?: boolean; onChange: (value: T) => void }) {
  const [expanded, setExpanded] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const selected = options.find(option => option.value === value);
  useEffect(() => {
    if (expanded) (root.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]:not(:disabled)') || root.current?.querySelector<HTMLButtonElement>('.player-menu-back'))?.focus();
  }, [expanded]);
  function back() { setExpanded(false); requestAnimationFrame(() => trigger.current?.focus()); }
  return <div ref={root} className="player-choice" data-expanded={expanded}>
    <button ref={trigger} type="button" className="player-menu-row" hidden={expanded} disabled={disabled} aria-expanded={expanded} onClick={() => setExpanded(true)}>
      <span>{label}</span><span className="player-menu-value">{selected?.icon && <img src={selected.icon} alt="" />}<TextMotion>{selected?.label || 'Automatic'}</TextMotion><ChevronRight size={14} aria-hidden="true" /></span>
    </button>
    {expanded && <div className="player-menu-options" role="group" aria-label={label} onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); back(); } }}>
      <button type="button" className="player-menu-row player-menu-back" onClick={back}><ChevronLeft size={16} aria-hidden="true" />{label}</button>
      {options.map(option => <button type="button" key={option.value} className="player-menu-row player-menu-option" aria-pressed={option.value === value} disabled={option.disabled} onClick={() => { if (option.value !== value) onChange(option.value); back(); }}>
        <span className="player-menu-name">{option.icon && <img src={option.icon} alt="" />}{option.label}</span>{option.value === value && <Check size={16} aria-hidden="true" />}
      </button>)}
    </div>}
  </div>;
}
