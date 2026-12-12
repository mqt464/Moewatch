import { isTauri } from '@tauri-apps/api/core';
import { openUrl } from '@tauri-apps/plugin-opener';

export function connectExternalLinks() {
  // Capture before menus consume the click; detect the desktop bridge at click time.
  document.addEventListener('click', event => {
    if (!isTauri() && !('__TAURI_INTERNALS__' in window)) return;
    if (event.defaultPrevented || event.button !== 0) return;
    const anchor = event.composedPath().find(node => node instanceof HTMLAnchorElement);
    if (!(anchor instanceof HTMLAnchorElement) || !anchor.href || anchor.hasAttribute('download')) return;
    const url = new URL(anchor.href);
    if (!['http:', 'https:'].includes(url.protocol) || url.origin === location.origin) return;
    event.preventDefault();
    void openUrl(url.href).catch(error => console.error('Could not open browser', error));
  }, { capture: true });
}
