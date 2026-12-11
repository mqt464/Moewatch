import { TextMotion } from './TextMotion';
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type KeyboardEvent } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { keyboardInput } from './motion';
import './choice-select.css';

export type SelectOption = { value: string; label: string; disabled?: boolean; destructive?: boolean };
type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange' | 'value' | 'children'> & {
  options: SelectOption[];
  placeholder?: string;
  variant: 'settings' | 'status';
 } & ({ multiple?: false; value: string; onValueChange: (value: string) => void } | { multiple: true; value: string[]; onValueChange: (value: string[]) => void });

export function ChoiceSelect({ value, multiple, options, placeholder, variant, onValueChange, disabled, ...props }: Props) {
  const generatedId = useId();
  const id = props.id || generatedId;
  const menuId = `${id}-options`;
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const search = useRef({ text: '', time: 0 });
  const openingEdge = useRef<'selected' | 'first' | 'last'>('selected');
  const isSelected = (option: SelectOption) => multiple ? value.includes(option.value) : value === option.value;
  const selected = options.find(isSelected);
  const label = multiple ? value.length ? options.filter(isSelected).map(option => option.label).join(', ') : 'None' : selected?.label || placeholder;

  function close(restoreFocus = true) {
    menu.current?.hidePopover();
    if (restoreFocus) trigger.current?.focus();
  }
  function place() {
    const bounds = trigger.current?.getBoundingClientRect();
    const panel = menu.current;
    if (!bounds || !panel) return;
    // Settings can zoom the whole interface; fixed positions use unzoomed coordinates.
    const zoom = Number(getComputedStyle(document.documentElement).zoom) || 1;
    const rect = { top: bounds.top / zoom, bottom: bounds.bottom / zoom, right: bounds.right / zoom, width: bounds.width / zoom };
    const width = innerWidth / zoom, viewportHeight = innerHeight / zoom;
    const below = viewportHeight - rect.bottom - 12;
    const above = rect.top - 12;
    const upwards = below < Math.min(panel.scrollHeight, 280) && above > below;
    const height = Math.min(320, Math.max(0, upwards ? above : below));
    panel.style.maxHeight = `${height}px`;
    panel.style.maxWidth = `${width - 24}px`;
    panel.style.minWidth = `${Math.min(rect.width, width - 24)}px`;
    panel.style.top = `${upwards ? Math.max(12, rect.top - Math.min(panel.scrollHeight, height) - 6) : rect.bottom + 6}px`;
    panel.style.left = `${Math.max(12, Math.min(rect.right - panel.offsetWidth, width - panel.offsetWidth - 12))}px`;
    panel.style.transformOrigin = upwards ? 'right bottom' : 'right top';
  }
  useEffect(() => {
    if (!open) return;
    if (disabled) { menu.current?.hidePopover(); return; }
    window.addEventListener('resize', place);
    // Anchored menus should not float away from their trigger when a page scrolls.
    const scroll = (event: Event) => { if (event.target instanceof Node && !menu.current?.contains(event.target)) menu.current?.hidePopover(); };
    window.addEventListener('scroll', scroll, true);
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', scroll, true); };
  }, [open, disabled]);

  function focusOption(edge: 'selected' | 'first' | 'last' = 'selected') {
    const items = menu.current?.querySelectorAll<HTMLButtonElement>('[role="option"]:not(:disabled)');
    const active = menu.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]:not(:disabled)');
    (edge === 'last' ? items?.[items.length - 1] : edge === 'first' ? items?.[0] : active || items?.[0])?.focus({ preventScroll: true });
    menu.current?.querySelector('[role="option"]:focus')?.scrollIntoView({ block: 'nearest' });
  }
  function keyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); return; }
    if (event.key === 'Tab') { close(); return; }
    const items = Array.from(menu.current?.querySelectorAll<HTMLButtonElement>('[role="option"]:not(:disabled)') || []);
    const index = items.findIndex(item => item === document.activeElement);
    const next = event.key === 'ArrowDown' ? (index + 1) % items.length : event.key === 'ArrowUp' ? (index - 1 + items.length) % items.length : event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : null;
    if (next !== null) { event.preventDefault(); items[next]?.focus(); return; }
    if (event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey || event.key === ' ') return;
    event.preventDefault();
    const previous = search.current;
    const text = (Date.now() - previous.time < 700 ? previous.text : '') + event.key.toLocaleLowerCase();
    search.current = { text, time: Date.now() };
    const prefix = [...text].every(character => character === text[0]) ? text[0] : text;
    const ordered = [...items.slice(index + 1), ...items.slice(0, index + 1)];
    ordered.find(item => item.textContent?.trim().toLocaleLowerCase().startsWith(prefix))?.focus();
  }

  return <>
    <button {...props} ref={trigger} id={id} type="button" role="combobox" value={multiple ? value.join(",") : value} disabled={disabled}
      className={`choice-trigger ${variant === 'settings' ? 'settings-select-trigger' : 'list-status-trigger'} ${props.className || ''}`}
      aria-haspopup="listbox" aria-expanded={open} aria-controls={menuId}
      popoverTarget={menuId}
      onClick={() => { openingEdge.current = 'selected'; }}
      onKeyDown={event => {
        if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
          event.preventDefault(); openingEdge.current = event.key === 'ArrowUp' || event.key === 'End' ? 'last' : event.key === 'Home' ? 'first' : 'selected';
          menu.current?.showPopover();
        } else if (open) keyDown(event);
      }}>
      <span className="choice-trigger-value"><TextMotion kind={typeof label === 'string' && /\d/.test(label) ? 'number' : 'label'}>{label}</TextMotion></span>
      {variant === 'status' ? <span className="list-status-arrow"><ChevronDown size={16} aria-hidden="true" /></span> : <ChevronDown size={14} aria-hidden="true" />}
    </button>
    <div ref={menu} id={menuId} className="choice-menu" popover="auto" role="listbox" aria-multiselectable={multiple || undefined} aria-labelledby={id}
      onBeforeToggle={event => {
        if (event.newState !== 'open') return;
        const panel = event.currentTarget;
        panel.dataset.instant = String(keyboardInput());
        panel.dataset.positioned = 'false';
        search.current = { text: '', time: 0 };
        // Measure after the browser puts the popover in the top layer, before painting it.
        queueMicrotask(() => { if (panel.matches(':popover-open')) { place(); panel.dataset.positioned = 'true'; } });
      }}
      onToggle={event => { const expanded = event.newState === 'open'; setOpen(expanded); if (expanded) { place(); event.currentTarget.dataset.positioned = 'true'; focusOption(openingEdge.current); } }}
      onBlur={event => { if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget) && event.relatedTarget !== trigger.current) close(false); }}
      onKeyDown={keyDown}>
      {options.map(option => <button key={option.value} type="button" role="option" tabIndex={-1} data-value={option.value}
        aria-selected={isSelected(option)} disabled={option.disabled} className={`choice-option${option.destructive ? ' is-destructive' : ''}`}
        onClick={() => {
          if (multiple) onValueChange(isSelected(option) ? value.filter(item => item !== option.value) : [...value, option.value]);
          else { close(); onValueChange(option.value); }
        }}>
        <span>{option.label}</span>{isSelected(option) && <Check size={15} aria-hidden="true" />}
      </button>)}
    </div>
  </>;
}
