import { useEffect, useRef } from 'react';
import type { Anime } from './catalog';

export function HeroDots({ items, active, select }: { items: Anime[]; active: number; select: (anime: Anime) => void }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = root.current;
    const hero = element?.closest('.hero');
    const fill = element?.querySelector('[aria-pressed="true"] .hero-dot-fill');
    if (!element || !hero || !fill || items.length < 2) return;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let inView = false;
    const progress = fill.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 7000, easing: 'linear', fill: 'forwards' });
    function sync() {
      if (motion.matches || !inView || document.hidden || hero?.matches(':hover, :focus-within')) progress.pause();
      else progress.play();
    }
    progress.onfinish = () => select(items[(active + 1) % items.length]);
    const observer = new IntersectionObserver(entries => { inView = entries[0].isIntersecting; sync(); }, { threshold: .35 });
    observer.observe(hero);
    const events = ['pointerenter', 'pointerleave', 'focusin', 'focusout'];
    events.forEach(event => hero.addEventListener(event, sync));
    document.addEventListener('visibilitychange', sync);
    motion.addEventListener('change', sync);
    sync();
    return () => {
      progress.cancel();
      observer.disconnect();
      events.forEach(event => hero.removeEventListener(event, sync));
      document.removeEventListener('visibilitychange', sync);
      motion.removeEventListener('change', sync);
    };
  }, [items, active, select]);
  if (items.length < 2) return null;
  return <div ref={root} className="hero-dots" role="group" aria-label="Choose featured anime">
    {items.map((anime, index) => <button key={anime.id} aria-label={'Show ' + anime.title} aria-pressed={index === active} onClick={() => select(anime)}><span className="hero-dot-track"><span className="hero-dot-fill" /></span></button>)}
  </div>;
}
