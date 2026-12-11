import { useActionNotification } from '../notifications';
import { TextMotion } from '../TextMotion';
import { Children, isValidElement, useEffect, useId, useState, type ButtonHTMLAttributes, type ComponentProps, type CSSProperties, type InputHTMLAttributes, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';
import { ChoiceSelect } from '../ChoiceSelect';
import './settings.css';

export function SettingsSection({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  const id = useId();
  return <section className="settings-section" aria-labelledby={id}><div className="settings-section-heading"><h2 id={id}>{title}</h2>{description && <p>{description}</p>}</div>{children}</section>;
}

export function SettingsCard({ children }: { children: ReactNode }) {
  return <div className="settings-card">{children}</div>;
}

type FieldBinding = { id: string; 'aria-describedby'?: string };
export type SettingsFeedback = { kind: 'pending' | 'success' | 'error'; message: string };

export function SettingRow({ title, description, feedback, stacked = false, disabled = false, children }: { title: ReactNode; description?: ReactNode; feedback?: SettingsFeedback; stacked?: boolean; disabled?: boolean; children: ReactNode | ((binding: FieldBinding) => ReactNode) }) {
  const id = useId();
  const isField = typeof children === 'function';
  const descriptionId = description ? `${id}-description` : undefined;
  const feedbackId = feedback ? `${id}-feedback` : undefined;
  return <div aria-disabled={disabled || undefined} className={`setting-row${stacked ? ' setting-row-stacked' : ''}`}><div className="setting-copy">{isField ? <label className="setting-title" htmlFor={id}>{title}</label> : <span className="setting-title">{title}</span>}{description && <p id={descriptionId}>{description}</p>}{feedback && <p id={feedbackId} className={`settings-row-feedback settings-row-feedback-${feedback.kind}`} role={feedback.kind === 'error' ? 'alert' : 'status'}><TextMotion immediate={feedback.kind === 'error'}>{feedback.message}</TextMotion></p>}</div><div className="setting-control">{isField ? children({ id, 'aria-describedby': [descriptionId, feedbackId].filter(Boolean).join(' ') || undefined }) : children}</div></div>;
}

type ToggleProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange'> & { onChange: (checked: boolean) => void };

export function SettingsToggle({ onChange, ...props }: ToggleProps) {
  return <span className="settings-toggle"><input {...props} type="checkbox" role="switch" onChange={event => onChange(event.target.checked)} /><span aria-hidden="true" /></span>;
}

type SliderProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange' | 'min' | 'max'> & { value: number; min?: number; max?: number; unit?: string; onChange: (value: number) => void };

export function SettingsSlider({ value, min = 0, max = 100, unit = '', onChange, ...props }: SliderProps) {
  const output = `${value}${unit}`;
  return <div className="settings-slider-control"><input {...props} className="settings-slider" type="range" min={min} max={max} value={value} aria-valuetext={output} style={{ '--slider-fill': `${max > min ? (value - min) / (max - min) * 100 : 0}%` } as CSSProperties} onChange={event => onChange(Number(event.target.value))} /><output htmlFor={props.id}><TextMotion kind="number">{output}</TextMotion></output></div>;
}

type SettingsSelectProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange' | 'value'> & {
  value: string | number;
  onValueChange: (value: string) => void;
};

export function SettingsSelect({ children, value, onValueChange, ...props }: SettingsSelectProps) {
  const options = Children.toArray(children).flatMap(child => {
    if (!isValidElement<ComponentProps<'option'>>(child) || child.type !== 'option') return [];
    return [{ value: String(child.props.value ?? ''), label: Children.toArray(child.props.children).join(''), disabled: child.props.disabled }];
  });
  return <ChoiceSelect {...props} variant="settings" value={String(value)} options={options} onValueChange={onValueChange} />;
}

export function SettingsInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`settings-input ${props.className || ''}`} />;
}

export function SettingsButton({ children, variant = 'default', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'default' | 'primary' | 'danger' }) {
  return <button {...props} type={props.type || 'button'} className={`settings-action settings-action-${variant} ${props.className || ''}`}>{Children.map(children, child => typeof child === 'string' || typeof child === 'number' ? <TextMotion kind="action">{child}</TextMotion> : child)}</button>;
}

export function SettingsNotice({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return <p className={`settings-notice${error ? ' settings-notice-error' : ''}`} role={error ? 'alert' : 'status'}>{Children.map(children, child => typeof child === 'string' || typeof child === 'number' ? <TextMotion immediate={error}>{child}</TextMotion> : child)}</p>;
}

export function SettingsCopyButton({ text, label = 'Copy', iconOnly = false, disabled = false }: { text: string; label?: string; iconOnly?: boolean; disabled?: boolean }) {
  const notification = useActionNotification(`clipboard-${useId()}`, copy);
  const [state, setState] = useState<'idle' | 'copying' | 'copied' | 'error'>('idle');
  useEffect(() => {
    if (state !== 'copied') return;
    const timer = setTimeout(() => setState('idle'), 2000);
    return () => clearTimeout(timer);
  }, [state]);
  useEffect(() => setState('idle'), [text]);
  async function copy() {
    setState('copying');
    try { await navigator.clipboard.writeText(text); setState('copied'); notification.clear(); }
    catch { setState('error'); notification.fail(null, 'Could not copy. Try again.'); }
  }
  const name = state === 'copied' ? 'Copied' : state === 'copying' ? 'Copying…' : state === 'error' ? 'Retry copy' : label;
  return <span className="settings-copy-control"><SettingsButton className={iconOnly ? 'settings-action-icon' : undefined} aria-label={iconOnly ? state === 'copied' ? `${label}: copied` : label : undefined} title={iconOnly ? name : undefined} disabled={disabled || state === 'copying'} onClick={() => void copy()}>
    {state === 'copied' ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}{!iconOnly && <TextMotion kind="action">{name}</TextMotion>}
  </SettingsButton><span className="sr-only" role="status">{state === 'copied' ? 'Copied to clipboard.' : ''}</span></span>;
}
