import { notify, notifyError, useActionNotification } from '../notifications';
import { toast } from 'sonner';
import { TextMotion } from '../TextMotion';
import { useSyncExternalStore } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import { check, type Update } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';
import { SettingRow, SettingsButton } from './controls';
let pending: Update | null = null;
let checking: Promise<Update | null> | undefined;
let message = '';
let busy = false;
const listeners = new Set<() => void>();
let snapshot = { available: false, status: message, busy };
function publish() {
 snapshot = { available: Boolean(pending), status: message, busy };
 listeners.forEach(listener => listener());
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export function useDesktopUpdates() {
 return useSyncExternalStore(subscribe, () => snapshot);
}
export function checkDesktopUpdates() {
 if (!isTauri()) return Promise.resolve(null);
 if (!checking) checking = check().then(update => { pending = update; message = update ? 'Version ' + update.version + ' is available.' : 'You are up to date.'; return update; }).catch(error => { message = 'Could not check for updates. Try again.'; throw error; }).finally(() => { checking = undefined; publish(); });
 return checking;
}
export async function installDesktopUpdate() {
 if (!pending || busy) return;
 busy = true;
 message = 'Downloading update...';
 notify('Downloading update…', { id: 'desktop-install', duration: Infinity });
 publish();
  try {
    await pending.downloadAndInstall(event => { if (event.event === 'Finished') { message = 'Installing update...'; notify('Installing update…', { id: 'desktop-install', duration: Infinity }); publish(); } });
    await relaunch();
    toast.dismiss('desktop-install');
  } catch (error) { message = ''; notifyError(error, 'Update failed. Try again.', { label: 'Retry', onClick: event => { event.preventDefault(); void installDesktopUpdate(); } }, 'desktop-install'); }
  finally { busy = false; publish(); }
}
export function DesktopUpdates() {
 const { status, available, busy: isBusy } = useDesktopUpdates();
 const notification = useActionNotification('desktop-check', action);
 async function action() {
  if (pending) return installDesktopUpdate();
  if (busy) return;
  busy = true;
  message = 'Checking for updates...';
  publish();
  try { await checkDesktopUpdates(); notification.clear(); }
  catch (error) { message = ''; notification.fail(error, 'Could not check for updates. Try again.'); }
  finally { busy = false; publish(); }
 }
 return <SettingRow title="Updates" description={<TextMotion immediate={status.includes('failed') || status.includes('Could not')}>{isTauri() ? status || 'Checks automatically. You choose when to install.' : 'Desktop updates are available in the Moewatch desktop app.'}</TextMotion>}><SettingsButton disabled={!isTauri() || isBusy} onClick={() => void action()}>{isBusy ? 'Please wait...' : available ? 'Install update' : 'Check for updates'}</SettingsButton></SettingRow>;
}
