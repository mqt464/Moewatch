import { useRef, useState, type ButtonHTMLAttributes } from 'react';
import { flushSync } from 'react-dom';

export function useReorder<T extends string>(id: T, order: T[], name: string, onChange: (order: T[]) => void) {
  const row = useRef<HTMLDivElement>(null);
  const drag = useRef<{ start: number; top: number; height: number; order: T[] } | null>(null);
  const [announcement, announce] = useState('');
  function move(target: T) {
    const next = order.filter(other => other !== id);
    next.splice(order.indexOf(target), 0, id);
    onChange(next);
    announce(`${name} moved to position ${next.indexOf(id) + 1} of ${next.length}`);
  }
  function reset() {
    row.current?.parentElement?.querySelectorAll<HTMLElement>('[data-reorder-id]').forEach(element => { element.style.order = ''; element.getAnimations().forEach(animation => animation.cancel()); });
    drag.current = null;
    if (row.current) { row.current.style.transform = ''; row.current.removeAttribute('data-dragging'); }
  }
  const handlers: ButtonHTMLAttributes<HTMLButtonElement> = {
    onKeyDown: event => {
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
      event.preventDefault();
      const target = order[order.indexOf(id) + (event.key === 'ArrowUp' ? -1 : 1)];
      if (target) move(target);
    },
    onPointerDown: event => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      const rect = row.current?.getBoundingClientRect();
      if (!rect) return;
      drag.current = { start: event.clientY, top: rect.top, height: rect.height, order };
      row.current?.setAttribute('data-dragging', 'true');
    },
    onPointerMove: event => {
      if (!drag.current || !row.current) return;
      const active = drag.current;
      const elements = [...(row.current.parentElement?.querySelectorAll<HTMLElement>('[data-reorder-id]') ?? [])];
      const center = active.top + event.clientY - active.start + active.height / 2;
      const others = active.order.filter(other => other !== id);
      const index = others.filter(other => {
        const element = elements.find(entry => entry.dataset.reorderId === other);
        if (!element) return false;
        const rect = element.getBoundingClientRect();
        const animatedOffset = new DOMMatrixReadOnly(getComputedStyle(element).transform).m42;
        return center >= rect.top - animatedOffset + rect.height / 2;
      }).length;
      const next = [...others];
      next.splice(index, 0, id);
      if (next.some((other, position) => active.order[position] !== other)) {
        const positions = new Map(elements.map(element => [element, element.getBoundingClientRect().top]));
        elements.forEach(element => {
          element.getAnimations().forEach(animation => animation.cancel());
          element.style.order = String(next.findIndex(other => other === element.dataset.reorderId));
        });
        active.order = next;
        if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches && document.documentElement.dataset.reduceMotion !== 'true') {
          elements.filter(element => element !== row.current).forEach(element => {
            const offset = (positions.get(element) ?? element.offsetTop) - element.getBoundingClientRect().top;
            element.animate([{ transform: `translateY(${offset}px)` }, { transform: 'translateY(0)' }], { duration: 180, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
          });
        }
      }
      const currentOffset = new DOMMatrixReadOnly(getComputedStyle(row.current).transform).m42;
      const layoutTop = row.current.getBoundingClientRect().top - currentOffset;
      row.current.style.transform = `translateY(${active.top + event.clientY - active.start - layoutTop}px)`;
    },
    onPointerUp: () => {
      if (!drag.current) return;
      const next = drag.current.order;
      flushSync(() => onChange(next));
      reset();
      announce(`${name} moved to position ${next.indexOf(id) + 1} of ${next.length}`);
    }, onPointerCancel: reset, onLostPointerCapture: reset
  };
  return { row, announcement, handlers };
}
