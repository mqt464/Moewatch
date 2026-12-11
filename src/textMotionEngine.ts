import { MorphController } from 'torph';
import { words } from 'torph/plugins/words';
import { mask } from 'torph/plugins/mask';
import type { TextMotionKind } from './TextMotion';

export function attachTextMotion(element: HTMLElement, kind: TextMotionKind, value: string) {
  const controller = new MorphController();
  controller.attach(element, {
    duration: kind === 'action' ? 160 : 130,
    ease: getComputedStyle(document.documentElement).getPropertyValue('--ease-out').trim(),
    locale: document.documentElement.lang || navigator.language,
    willChange: false,
    respectReducedMotion: true,
    ...(kind === 'label' ? { plugins: [words()] } : kind === 'action' ? { plugins: [mask({ stagger: 0, tilt: 0, bounce: false, clear: 0 })] } : {}),
    disabled: true,
  });
  controller.update(value);
  return controller;
}
