import { useEffect, useId, useRef, useState } from 'react';
import { SettingsButton } from './controls';

export type ConfirmationAction = { title: string; description: string; confirmLabel: string; run: () => void | Promise<void> };

export function SettingsConfirmation({ action, onClose }: { action: ConfirmationAction; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId(), descriptionId = useId();
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => { const element = dialog.current; if (element && !element.open) element.showModal(); }, []);
  async function confirm() {
    if (busy) return;
    setBusy(true); setError('');
    try { await action.run(); dialog.current?.close(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not complete this action.'); }
    finally { setBusy(false); }
  }
  return <dialog ref={dialog} className="settings-confirmation" aria-labelledby={titleId} aria-describedby={descriptionId} aria-busy={busy} onClose={onClose} onCancel={event => { if (busy) event.preventDefault(); }}>
    <h2 id={titleId}>{action.title}</h2><p id={descriptionId}>{action.description}</p>
    {error && <p role="alert" className="settings-confirmation-error">{error}</p>}
    <div className="settings-confirmation-actions"><SettingsButton autoFocus disabled={busy} onClick={() => dialog.current?.close()}>Cancel</SettingsButton><SettingsButton variant="danger" disabled={busy} onClick={() => void confirm()}>{busy ? 'Working…' : action.confirmLabel}</SettingsButton></div>
  </dialog>;
}
