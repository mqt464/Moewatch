import { useEffect, useRef } from 'react';
import type { MorphController } from 'torph';
import { usePreferences } from './PreferencesContext';
import { keyboardInput } from './motion';

export type TextMotionKind = 'label' | 'action' | 'number';

function AnimatedValue({ value, kind }: { value: string; kind: TextMotionKind }) {
  const element = useRef<HTMLSpanElement>(null);
  const controller = useRef<MorphController | null>(null);
  const initial = useRef(value);
  useEffect(() => () => {
    controller.current?.destroy();
    controller.current = null;
  }, []);
  useEffect(() => {
    if (value === initial.current && !controller.current) return;
    let cancelled = false;
    const immediate = keyboardInput();
    // Static labels never allocate an engine. A disabled label unmounts this component.
    void import('./textMotionEngine').then(({ attachTextMotion }) => {
      if (cancelled || !element.current) return;
      controller.current ??= attachTextMotion(element.current, kind, element.current.textContent || '');
      controller.current.configure({ disabled: immediate });
      controller.current.update(value);
    }).catch(() => { if (!cancelled && element.current) element.current.textContent = value; });
    return () => { cancelled = true; };
  }, [value, kind]);
  return <span aria-hidden="true" ref={element}>{initial.current}</span>;
}

export function TextMotion({ children, kind = 'label', immediate = false }: { children: string | number | undefined; kind?: TextMotionKind; immediate?: boolean }) {
  const { textMotionReduced } = usePreferences();
  const value = String(children ?? '');
  const disabled = textMotionReduced || immediate;
  if (disabled) return <span className="text-motion" data-text-motion="off">{value}</span>;
  return <span className="text-motion" data-text-motion={kind}>
    <span className="sr-only">{value}</span>
    <AnimatedValue key={kind} value={value} kind={kind} />
  </span>;
}
