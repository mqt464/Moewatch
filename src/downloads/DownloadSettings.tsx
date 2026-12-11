import { TextMotion } from '../TextMotion';
import { useEffect, useState } from 'react';
import { FolderOpen } from 'lucide-react';
import { apiRequest } from '../api';
import { usePreferences } from '../PreferencesContext';
import { SettingRow, SettingsButton, SettingsCard, SettingsCopyButton, SettingsInput, SettingsNotice, SettingsSelect, type SettingsFeedback } from '../settings/controls';
import { formatBytes, useDownloads } from './DownloadsContext';
import type { DownloadQuality } from '../../shared/downloads';

export function DownloadSettings() {
  const { data, error, refresh } = useDownloads();
  const { preferences, update } = usePreferences();
  const [editing, setEditing] = useState(false), [location, setLocation] = useState(''), [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<(SettingsFeedback & { action: 'location' | 'simultaneous' | 'limit' }) | null>(null);
  useEffect(() => { if (!editing) setLocation(data?.location || ''); }, [data?.location, editing]);
  async function change(picker = false) {
    setBusy(true); setFeedback({ action: 'location', kind: 'pending', message: 'Selecting folder…' });
    try {
      if (picker) {
        const response = await fetch('/api/v1/downloads/pick-folder', { method: 'POST' });
        if (!response.ok) { const body = await response.json(); throw new Error(body.error?.message || 'Could not select folder.'); }
      } else await apiRequest('/downloads/location', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ location }) });
      await refresh(); setEditing(false); setFeedback({ action: 'location', kind: 'success', message: 'Download location saved.' });
    } catch (error) { setFeedback({ action: 'location', kind: 'error', message: error instanceof Error ? error.message : 'Could not change folder.' }); if (picker) setEditing(true); }
    finally { setBusy(false); }
  }
  async function setDownloadSettings(patch: Partial<{ simultaneous: number; limitGiB: number }>) {
    const action = 'simultaneous' in patch ? 'simultaneous' : 'limit';
    setBusy(true); setFeedback({ action, kind: 'pending', message: 'Saving…' });
    try { await apiRequest('/downloads/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ simultaneous: 1, limitGiB: 0, ...data?.settings, ...patch }) }); await refresh(); setFeedback({ action, kind: 'success', message: 'Saved.' }); }
    catch (error) { setFeedback({ action, kind: 'error', message: error instanceof Error ? error.message : 'Could not save download settings.' }); }
    finally { setBusy(false); }
  }
  const storage = data?.storage;
  const total = storage?.total || 0;
  const capacity = storage?.capacity || 0;
  const segments = [
    { category: 'video', label: 'Video', bytes: storage?.video || 0 },
    { category: 'artwork', label: 'Artwork', bytes: storage?.artwork || 0 },
    { category: 'subtitles', label: 'Subtitles', bytes: storage?.subtitles || 0 },
    ...(capacity ? [
      { category: 'other', label: 'Other', bytes: Math.max(0, capacity - storage!.free - total) },
      { category: 'unused', label: 'Unused', bytes: storage!.free },
    ] : []),
  ];
  return <section className="download-settings" aria-labelledby="downloads-settings-heading"><h2 id="downloads-settings-heading" className="sr-only">Download settings</h2>
    <SettingsCard>
      <SettingRow title={<span className="download-storage-heading"><span>Local storage</span>{capacity > 0 && <span><TextMotion kind="number">{`${formatBytes(storage!.free)} available`}</TextMotion></span>}</span>} stacked>
        <div className="download-storage">
          <div className="download-storage-bar" role="img" aria-label={`Downloads use ${formatBytes(total)}. ${segments.map(segment => `${segment.label} ${formatBytes(segment.bytes)}`).join(', ')}.`}>{segments.filter(segment => segment.bytes > 0).map(({ category, bytes }) => <span key={category} className={`storage-${category}`} style={{ width: `${capacity || total ? bytes / (capacity || total) * 100 : 0}%` }} />)}</div>
          <div className="download-storage-legend">{segments.map(({ category, label, bytes }) => <span key={category}><i className={`storage-${category}`} />{label} <span><TextMotion kind="number">{formatBytes(bytes)}</TextMotion></span></span>)}</div>
        </div>
      </SettingRow>
      <SettingRow title="Download quality">{binding => <SettingsSelect {...binding} value={preferences.downloadQuality} onValueChange={value => update({ downloadQuality: Number(value) as DownloadQuality })}><option value={480}>480p</option><option value={720}>720p</option><option value={1080}>1080p</option></SettingsSelect>}</SettingRow>
      <SettingRow title="Simultaneous downloads" feedback={feedback?.action === 'simultaneous' ? feedback : undefined}>{binding => <SettingsSelect {...binding} disabled={busy || !data || data.canManage === false} value={data?.settings?.simultaneous || 1} onValueChange={value => void setDownloadSettings({ simultaneous: Number(value) })}>{[1,2,3].map(value => <option key={value} value={value}>{value} series</option>)}</SettingsSelect>}</SettingRow>
      <SettingRow title="Storage limit" feedback={feedback?.action === 'limit' ? feedback : undefined}>{binding => <SettingsSelect {...binding} disabled={busy || !data || data.canManage === false} value={data?.settings?.limitGiB || 0} onValueChange={value => void setDownloadSettings({ limitGiB: Number(value) })}>{[0,10,25,50,100,250].map(value => <option key={value} value={value}>{value ? value + ' GB' : 'No limit'}</option>)}</SettingsSelect>}</SettingRow>
      <SettingRow title="Download location" stacked feedback={feedback?.action === 'location' ? feedback : undefined} description={data?.canManage === false ? 'Managed on the host computer.' : undefined}>
        <div className="settings-path"><span title={data?.location}>{data?.location || 'Loading…'}</span><SettingsCopyButton text={data?.location || ''} label="Copy download location" iconOnly disabled={!data?.location} /></div>
        <SettingsButton disabled={busy || !data || data.canManage === false} onClick={() => data?.canPickFolder ? void change(true) : setEditing(true)}><FolderOpen size={14} aria-hidden="true" />{busy && feedback?.action === 'location' ? 'Selecting…' : 'Change folder'}</SettingsButton>
      </SettingRow>
      {editing && <SettingRow title="Host folder" stacked>{binding => <form className="download-folder-form" onSubmit={event => { event.preventDefault(); void change(); }}><SettingsInput {...binding} value={location} onChange={event => setLocation(event.target.value)} required /><SettingsButton type="submit" disabled={busy}>Save</SettingsButton><SettingsButton onClick={() => setEditing(false)}>Cancel</SettingsButton></form>}</SettingRow>}

    </SettingsCard>
    {error && <SettingsNotice error>{error}</SettingsNotice>}
  </section>;
}
