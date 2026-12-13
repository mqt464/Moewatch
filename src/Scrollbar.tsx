import { useLayoutEffect, useState, useRef, useId, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import './scrollbars.css';

// One overlay implementation for the document and every overflow container.
export function Scrollbars() {
  const [viewports, setViewports] = useState<{ viewport: HTMLElement; key: number; host: Element }[]>([]);
  useLayoutEffect(() => {
    let frame = 0;
    let nextKey = 1;
    const known = new Map([[document.documentElement, 0]]);
    const dirty = new Set<Element>([document.body]);
    const observed = new Set<Element>();
    const check = (element: HTMLElement) => {
      if (element.closest('[data-scroll-overlay], [data-scroll-controls]')) return;
      // Portals live outside their viewport and do not inherit its inert state.
      if (element.closest('[inert]')) {
        known.delete(element);
        return;
      }
      const style = getComputedStyle(element);
      if (/(auto|scroll)/.test(style.overflowX + style.overflowY)) {
        if (!known.has(element)) known.set(element, nextKey++);
      } else known.delete(element);
    };
    const scan = () => {
      frame = 0;
      for (const element of known.keys()) if (!element.isConnected) known.delete(element);
      for (const root of dirty) {
        if (!root.isConnected) continue;
        if (root instanceof HTMLElement && root !== document.body) check(root);
        for (const child of root.querySelectorAll<HTMLElement>('*')) check(child);
      }
      dirty.clear();
      const next = [...known.keys()].sort((a, b) => a === b ? 0 : a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
      const targets = new Set<Element>([document.body, ...next]);
      for (const element of next) for (const child of element.children) targets.add(child);
      for (const element of observed) if (!targets.has(element)) { resize.unobserve(element); observed.delete(element); }
      for (const element of targets) if (!observed.has(element)) { resize.observe(element); observed.add(element); }
      window.dispatchEvent(new Event('scrollbars:layout'));
      const entries = next.map(viewport => ({ viewport, key: known.get(viewport)!, host: viewport.closest('dialog, [popover]') ?? document.body }));
      setViewports(previous => previous.length === entries.length && previous.every((item, i) => item.key === entries[i].key && item.viewport === entries[i].viewport && item.host === entries[i].host) ? previous : entries);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(scan); };
    const resize = new ResizeObserver(schedule);
    const mutations = new MutationObserver(records => {
      for (const record of records) {
        if (!(record.target instanceof Element) || record.target.closest('[data-scroll-overlay], [data-scroll-controls]')) continue;
        // Classes on a parent can change overflow rules throughout its subtree.
        if (record.type === 'attributes') dirty.add(record.target);
        else for (const node of record.addedNodes) if (node instanceof Element) dirty.add(node);
        schedule();
      }
    });
    mutations.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'open', 'hidden', 'popover', 'inert'] });
    const refresh = () => { dirty.clear(); dirty.add(document.body); schedule(); };
    window.addEventListener('resize', refresh);
    scan();
    return () => { resize.disconnect(); mutations.disconnect(); cancelAnimationFrame(frame); window.removeEventListener('resize', refresh); };
  }, []);
  return createPortal(<div role="region" aria-label="Scroll controls" data-scroll-controls="">
    {viewports.map(({ viewport, key, host }) => <Scrollbar key={key} viewport={viewport} host={host} />)}
  </div>, document.body);
}

function Scrollbar({ viewport, host }: { viewport: HTMLElement; host: Element }) {
  const overlay = useRef<HTMLDivElement>(null);
  const controlId = useId();
  useLayoutEffect(() => {
    if (viewport.id) return;
    viewport.id = `scroll-viewport-${controlId}`;
    return () => { if (viewport.id === `scroll-viewport-${controlId}`) viewport.removeAttribute('id'); };
  }, [viewport, controlId]);
  const root = viewport === document.documentElement;

  useLayoutEffect(() => {
    const layer = overlay.current!;
    let timer: ReturnType<typeof setTimeout>;
    let frame = 0;
    let layoutDirty = true;
    let hovered = false;
    let dragging = false;
    let focused = false;
    const axes = ['y', 'x'] as const;
    const tracks = axes.map(axis => layer.querySelector<HTMLElement>(`[data-axis=${axis}]`)!);
    const fades = ['top', 'bottom', 'left', 'right'].map(edge => layer.querySelector<HTMLElement>(`[data-edge=${edge}]`)!);
    const geometry = [0, 1].map(() => ({ position: 0, max: 0, length: 0, thumb: 0, size: 0, enabled: false }));
    const hide = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { if (!hovered && !dragging && !focused) layer.dataset.active = 'false'; }, 900);
    };
    const reveal = () => {
      if (layer.dataset.active !== 'true') layer.dataset.active = 'true';
      hide();
    };
    const syncPosition = () => {
      // Scroll offsets do not change viewport dimensions, clipping or colors.
      const positions = [viewport.scrollTop, Math.abs(viewport.scrollLeft)];
      axes.forEach((axis, i) => {
        const g = geometry[i];
        const position = Math.min(g.max, Math.max(0, positions[i]));
        g.position = position;
        const track = tracks[i];
        const now = String(Math.round(position));
        if (track.getAttribute('aria-valuenow') !== now) track.setAttribute('aria-valuenow', now);
        const knob = track.firstElementChild as HTMLElement;
        knob.style.transform = `translate${i === 0 ? 'Y' : 'X'}(${g.max ? position / g.max * (g.length - g.thumb) : 0}px)`;
        const limits = [Math.min(20, g.size * .08), Math.min(40, g.size * .16)];
        const distances = [position, g.max - position];
        limits.forEach((limit, edge) => {
          const fade = fades[i * 2 + edge];
          const extent = Math.max(0, Math.min(limit, distances[edge]));
          fade.style.transform = `scale${i === 0 ? 'Y' : 'X'}(${limit ? extent / limit : 0})`;
          fade.style.opacity = g.enabled && extent > .5 ? '1' : '0';
        });
      });
    };
    const sync = () => {
      frame = 0;
      if (!layoutDirty) { syncPosition(); return; }
      layoutDirty = false;
      const bounds = root ? { left: 0, top: 0, width: innerWidth, height: innerHeight } : viewport.getBoundingClientRect();
      const width = root ? innerWidth : viewport.clientWidth;
      const height = root ? innerHeight : viewport.clientHeight;
      const left = bounds.left + (root ? 0 : viewport.clientLeft);
      const top = bounds.top + (root ? 0 : viewport.clientTop);
      // Clip overlays to scroll/clipping ancestors, including offscreen carousels.
      let clipTop = Math.max(0, -top), clipLeft = Math.max(0, -left);
      let clipBottom = Math.max(0, top + height - innerHeight), clipRight = Math.max(0, left + width - innerWidth);
      for (let ancestor = viewport.parentElement; ancestor && !root; ancestor = ancestor.parentElement) {
        const style = getComputedStyle(ancestor);
        const clipsY = /(auto|scroll|hidden|clip)/.test(style.overflowY);
        const clipsX = /(auto|scroll|hidden|clip)/.test(style.overflowX);
        if (!clipsY && !clipsX) continue;
        const rect = ancestor.getBoundingClientRect();
        if (clipsY) { clipTop = Math.max(clipTop, rect.top - top); clipBottom = Math.max(clipBottom, top + height - rect.bottom); }
        if (clipsX) { clipLeft = Math.max(clipLeft, rect.left - left); clipRight = Math.max(clipRight, left + width - rect.right); }
      }
      let background = 'rgb(0, 0, 0)';
      for (let ancestor: HTMLElement | null = viewport; ancestor; ancestor = ancestor.parentElement) {
        const color = getComputedStyle(ancestor).backgroundColor;
        if (color !== 'rgba(0, 0, 0, 0)' && color !== 'transparent') { background = color; break; }
      }
      const style = getComputedStyle(viewport);
      const backgroundColor = style.getPropertyValue('--scroll-area-background').trim() || background;
      const overflow = [style.overflowY, style.overflowX];
      const totals = [viewport.scrollHeight, viewport.scrollWidth];
      // Finish geometry/style reads before writing overlay layout.
      Object.assign(layer.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
      layer.style.clipPath = `inset(${clipTop}px ${clipRight}px ${clipBottom}px ${clipLeft}px)`;
      if (layer.style.getPropertyValue('--scroll-background') !== backgroundColor) layer.style.setProperty('--scroll-background', backgroundColor);
      axes.forEach((axis, i) => {
        const vertical = axis === 'y';
        const size = vertical ? height : width;
        const total = totals[i];
        const max = Math.max(0, total - size);
        const length = Math.max(0, size - 8);
        const thumb = Math.min(length, Math.max(28, length * size / Math.max(total, 1)));
        const enabled = max > 1 && (root ? !/(hidden|clip)/.test(overflow[i]) : /(auto|scroll)/.test(overflow[i]));
        geometry[i] = { position: 0, max, length, thumb, size, enabled };
        const track = tracks[i];
        if (track.hidden !== !enabled) track.hidden = !enabled;
        if (track.getAttribute('aria-valuemax') !== String(max)) track.setAttribute('aria-valuemax', String(max));
        const knob = track.firstElementChild as HTMLElement;
        knob.style[vertical ? 'height' : 'width'] = `${thumb}px`;
        const leading = Math.min(20, size * .08);
        const trailing = Math.min(40, size * .16);
        for (const [fade, extent] of [[fades[i * 2], leading], [fades[i * 2 + 1], trailing]] as const) {
          fade.style[vertical ? 'height' : 'width'] = `${Math.max(0, extent)}px`;
        }
      });
      syncPosition();
    };
    const schedulePosition = () => { if (!frame) frame = requestAnimationFrame(sync); };
    const schedule = () => { layoutDirty = true; schedulePosition(); };
    const scroll = (event: Event) => {
      const target = event.target === document ? document.documentElement : event.target;
      // A sibling/descendant scroll does not move this viewport or its thumb.
      // Ancestor scrolling does move its fixed overlay, so keep that in sync.
      if (target !== viewport && !(target instanceof Element && target.contains(viewport))) return;
      if (target === viewport) schedulePosition(); else schedule();
      if (target === viewport) reveal();
    };
    const move = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || (!hovered && tracks[0].hidden && tracks[1].hidden && layer.dataset.hover !== 'true')) return;
      const rect = layer.getBoundingClientRect();
      const inBounds = event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
      const wasHovered = hovered;
      hovered = inBounds && ((!tracks[0].hidden && rect.right - event.clientX <= 24) || (!tracks[1].hidden && rect.bottom - event.clientY <= 24));
      if (layer.dataset.hover !== String(hovered)) layer.dataset.hover = String(hovered);
      if (hovered) reveal(); else if (wasHovered) hide();
    };
    const listeners: (() => void)[] = [];
    tracks.forEach((track, i) => {
      const vertical = i === 0;
      let start = 0, initial = 0;
      const write = (value: number) => {
        const rtl = !vertical && getComputedStyle(viewport).direction === 'rtl';
        viewport.scrollTo({ [vertical ? 'top' : 'left']: rtl ? -value : value, behavior: 'instant' });
      };
      const down = (event: PointerEvent) => {
        if (event.button !== 0) return;
        event.preventDefault();
        track.focus({ preventScroll: true });
        focused = false;
        track.setPointerCapture(event.pointerId);
        dragging = true;
        layer.dataset.dragging = 'true';
        start = vertical ? event.clientY : event.clientX;
        const g = geometry[i];
        if (event.target === track) {
          const rect = track.getBoundingClientRect();
          write(((start - (vertical ? rect.top : rect.left) - g.thumb / 2) / Math.max(1, g.length - g.thumb)) * g.max);
        }
        initial = vertical ? viewport.scrollTop : Math.abs(viewport.scrollLeft);
        reveal();
      };
      const drag = (event: PointerEvent) => {
        if (!track.hasPointerCapture(event.pointerId)) return;
        const g = geometry[i];
        write(initial + ((vertical ? event.clientY : event.clientX) - start) * g.max / Math.max(1, g.length - g.thumb));
        reveal();
      };
      const release = () => { dragging = false; layer.dataset.dragging = 'false'; hide(); };
      const focus = () => { focused = track.matches(':focus-visible'); reveal(); };
      const blur = () => { focused = false; hide(); };
      const key = (event: KeyboardEvent) => {
        focused = true;
        const g = geometry[i];
        const steps: Record<string, number> = { Home: 0, End: g.max, PageDown: g.position + g.length * .9, PageUp: g.position - g.length * .9, [vertical ? 'ArrowDown' : 'ArrowRight']: g.position + 40, [vertical ? 'ArrowUp' : 'ArrowLeft']: g.position - 40 };
        if (steps[event.key] === undefined) return;
        event.preventDefault(); write(steps[event.key]); reveal();
      };
      track.addEventListener('pointerdown', down); track.addEventListener('pointermove', drag); track.addEventListener('lostpointercapture', release);
      track.addEventListener('focus', focus); track.addEventListener('blur', blur); track.addEventListener('keydown', key);
      listeners.push(() => { track.removeEventListener('pointerdown', down); track.removeEventListener('pointermove', drag); track.removeEventListener('lostpointercapture', release); track.removeEventListener('focus', focus); track.removeEventListener('blur', blur); track.removeEventListener('keydown', key); });
    });
    const resize = new ResizeObserver(schedule);
    resize.observe(viewport);
    for (const child of viewport.children) if (!child.hasAttribute('data-scroll-overlay')) resize.observe(child);
    const mutations = new MutationObserver(records => { if (records.some(record => !(record.target instanceof Element && record.target.closest('[data-scroll-overlay]')))) schedule(); });
    mutations.observe(viewport, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['style', 'class', 'open', 'hidden'] });
    viewport.addEventListener('input', schedule);
    window.addEventListener('scrollbars:layout', schedule);
    document.addEventListener('scroll', scroll, true);
    document.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('resize', schedule);
    sync();
    return () => { clearTimeout(timer); cancelAnimationFrame(frame); resize.disconnect(); mutations.disconnect(); listeners.forEach(remove => remove()); viewport.removeEventListener('input', schedule); window.removeEventListener('scrollbars:layout', schedule); document.removeEventListener('scroll', scroll, true); document.removeEventListener('pointermove', move); window.removeEventListener('resize', schedule); };
  }, [viewport, root, host]);
  const label = root ? 'Page scroll' : viewport.getAttribute('aria-label') || 'Content scroll';
  const layer = <div ref={overlay} data-scroll-overlay="" data-active="false" style={{ position: 'fixed' } as CSSProperties}>
    {['top', 'bottom', 'left', 'right'].map(edge => <span key={edge} data-edge={edge} aria-hidden="true" />)}
    {(['y', 'x'] as const).map(axis => <div key={axis} data-axis={axis} role="scrollbar" aria-label={axis === 'y' ? label : `${label} horizontal`} aria-controls={viewport.id || `scroll-viewport-${controlId}`} aria-orientation={axis === 'y' ? 'vertical' : 'horizontal'} aria-valuemin={0} aria-valuemax={0} aria-valuenow={0} tabIndex={0}><span /></div>)}
  </div>;
  return host === document.body ? layer : createPortal(layer, host);
}
