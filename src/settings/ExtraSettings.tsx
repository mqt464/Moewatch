import { useRef, useState } from 'react';
import { Download, Upload, RotateCcw, Trash2 } from 'lucide-react';
import { useAccount } from '../AccountContext';
import { usePreferences } from '../PreferencesContext';
import { cardDetailOptions, defaultPreferences, readPreferences } from '../preferences';
import { ChoiceSelect } from '../ChoiceSelect';
import { HomeSectionRow } from './HomeSectionRow';
import { defaultHomeLayout } from '../homeLayout';
import { readLibrary } from '../library';
import { version } from '../../package.json';
import { SettingRow, SettingsButton, SettingsCard, SettingsCopyButton, SettingsSelect, SettingsToggle, type SettingsFeedback } from './controls';
import { SettingsConfirmation, type ConfirmationAction } from './SettingsConfirmation';
import showcase from './subtitlePreview.json';
import { subtitleTextStyle, subtitleFonts, subtitleOutlines, subtitleWeights } from '../playback/subtitleAppearance';

export function AppearanceSettings() {
  const { preferences, update } = usePreferences();
  const layout = preferences.homeLayout;
  return <>
    <SettingsCard>
      <SettingRow title="Anime titles">{binding => <SettingsSelect {...binding} value={preferences.titleLanguage} onValueChange={titleLanguage => update({ titleLanguage })}><option value="english">English</option><option value="romaji">Romaji</option></SettingsSelect>}</SettingRow>
      <SettingRow title="Card size">{binding => <SettingsSelect {...binding} value={preferences.cardSize} onValueChange={cardSize => update({ cardSize })}><option value="small">Small</option><option value="medium">Medium</option><option value="large">Large</option></SettingsSelect>}</SettingRow>
      <SettingRow title="Card details">{binding => <ChoiceSelect {...binding} variant="settings" multiple value={preferences.cardDetails} options={cardDetailOptions} onValueChange={cardDetails => update({ cardDetails })} />}</SettingRow>
      <SettingRow title="Background artwork">{binding => <SettingsSelect {...binding} value={preferences.backgroundArtwork} onValueChange={backgroundArtwork => update({ backgroundArtwork })}><option value="full">Full</option><option value="dimmed">Dimmed</option><option value="off">Off</option></SettingsSelect>}</SettingRow>
    </SettingsCard>
    <SettingsCard>
      <SettingRow title="Show hero">{binding => <SettingsToggle {...binding} checked={layout.hero} onChange={hero => update({ homeLayout: { ...layout, hero } })} />}</SettingRow>
      <SettingRow title="Watching cards">{binding => <SettingsSelect {...binding} value={layout.continueStyle} onValueChange={value => update({ homeLayout: { ...layout, continueStyle: value === 'portrait' ? 'portrait' : 'landscape' } })}><option value="portrait">Portrait</option><option value="landscape">Landscape</option></SettingsSelect>}</SettingRow>
      <SettingRow title="Reset home layout"><SettingsButton onClick={() => update({ homeLayout: structuredClone(defaultHomeLayout) })}><RotateCcw size={15} aria-hidden="true" />Reset</SettingsButton></SettingRow>
    </SettingsCard>
    <SettingsCard>
      <div className="provider-priority-list">{layout.order.map(id => <HomeSectionRow key={id} id={id} layout={layout} onChange={homeLayout => update({ homeLayout })} />)}</div>
    </SettingsCard>
  </>;
}

export function AccessibilitySettings() {
  const { preferences, update } = usePreferences();
  return <>
    <SettingsCard>
      <SettingRow title="Reduced motion">{binding => <SettingsToggle {...binding} checked={preferences.reduceMotion} onChange={reduceMotion => update({ reduceMotion })} />}</SettingRow>
      <SettingRow title="Reduce text motion">{binding => <SettingsToggle {...binding} checked={preferences.reduceMotion || preferences.reduceTextMotion} disabled={preferences.reduceMotion} onChange={reduceTextMotion => update({ reduceTextMotion })} />}</SettingRow>
      <SettingRow title="Interface size">{binding => <SettingsSelect {...binding} value={preferences.textSize} onValueChange={value => update({ textSize: Number(value) })}><option value={100}>Default</option><option value={112}>Larger</option><option value={125}>Largest</option></SettingsSelect>}</SettingRow>
    </SettingsCard>
  </>;
}

export function DataSettings() {
  const { library, restoreLibrary, clearHistory, user } = useAccount();
  const { preferences, update } = usePreferences();
  const input = useRef<HTMLInputElement>(null);
  const [feedback, setFeedback] = useState<(SettingsFeedback & { action: 'export' | 'import' | 'history' | 'reset' }) | null>(null);
  const [confirmation, setConfirmation] = useState<ConfirmationAction | null>(null);
  function exportBackup() {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ version: 1, library, preferences }, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = 'moewatch-backup.json'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setFeedback({ action: 'export', kind: 'success', message: 'Backup exported.' });
  }
  async function importBackup(file: File) {
    setFeedback(null);
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('Choose a backup smaller than 10 MB.');
      const raw = JSON.parse(await file.text());
      if (raw?.version !== 1 || !Array.isArray(raw.library?.saved) || !Array.isArray(raw.library?.progress) || !raw.preferences || typeof raw.preferences !== 'object') throw new Error('Choose a Moewatch backup file.');
      const restored = readLibrary(JSON.stringify(raw.library));
      if (restored.saved.length !== raw.library.saved.length || restored.progress.length !== raw.library.progress.length) throw new Error('This backup contains invalid library data.');
      const preferences = readPreferences(JSON.stringify(raw.preferences));
      setConfirmation({ title: 'Restore backup?', description: 'This replaces your library and settings, including on shared devices. AniList stays unchanged.', confirmLabel: 'Restore backup', run: () => {
        restoreLibrary(restored); update(preferences); setFeedback({ action: 'import', kind: 'success', message: 'Backup restored.' });
      } });
    } catch (failure) { setFeedback({ action: 'import', kind: 'error', message: failure instanceof Error ? failure.message : 'Could not restore backup.' }); }
  }
  return <>
    <SettingsCard>
      <SettingRow title="Back up library and settings" feedback={feedback?.action === 'export' ? feedback : undefined}><SettingsButton onClick={exportBackup}><Download size={15} aria-hidden="true" />Export</SettingsButton></SettingRow>
      <SettingRow title="Restore backup" feedback={feedback?.action === 'import' ? feedback : undefined} description={user ? 'AniList stays unchanged. Shared devices update too.' : 'Replaces library and settings on shared devices too.'}><SettingsButton onClick={() => input.current?.click()}><Upload size={15} aria-hidden="true" />Import</SettingsButton><input className="sr-only" ref={input} type="file" accept="application/json,.json" aria-label="Backup file" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void importBackup(file); }} /></SettingRow>
    </SettingsCard>
    <SettingsCard>
      <SettingRow title="Clear watch history" feedback={feedback?.action === 'history' ? feedback : undefined} description="Shared devices update too."><SettingsButton variant="danger" onClick={() => setConfirmation({ title: 'Clear watch history?', description: 'This clears watch progress on this device and shared devices. Your saved library stays unchanged.', confirmLabel: 'Clear history', run: () => { clearHistory(); setFeedback({ action: 'history', kind: 'success', message: 'Watch history cleared.' }); } })}><Trash2 size={15} aria-hidden="true" />Clear</SettingsButton></SettingRow>
      <SettingRow title="Reset settings" feedback={feedback?.action === 'reset' ? feedback : undefined}><SettingsButton variant="danger" onClick={() => setConfirmation({ title: 'Reset settings?', description: 'This restores your preferences to their defaults. Your library and watch history stay saved.', confirmLabel: 'Reset settings', run: () => { update(structuredClone(defaultPreferences)); setFeedback({ action: 'reset', kind: 'success', message: 'Settings reset.' }); } })}><RotateCcw size={15} aria-hidden="true" />Reset</SettingsButton></SettingRow>
    </SettingsCard>
    {confirmation && <SettingsConfirmation action={confirmation} onClose={() => setConfirmation(null)} />}
  </>;
}

export function Diagnostics() {
  return <SettingRow title="Diagnostics"><SettingsCopyButton text={`Moewatch ${version}\n${navigator.userAgent}\nOnline: ${navigator.onLine}`} /></SettingRow>;
}

export function SubtitleSettings() {
  const { preferences, update } = usePreferences();
  return <>
    <SettingsCard>
      <figure className="subtitle-settings-hero" aria-label="Live subtitle preview">
        <img src={showcase.image} width={1280} height={720} alt={showcase.description} />
        <div className="subtitle-preview-captions"><span className="subtitle-text" style={subtitleTextStyle(preferences)}>{showcase.caption}</span></div>
      </figure>
      <SettingRow title="Subtitles">{binding => <SettingsToggle {...binding} checked={preferences.subtitles} onChange={subtitles => update({ subtitles })} />}</SettingRow>
    </SettingsCard>
    <SettingsCard>
      <SettingRow title="Text size">{binding => <SettingsSelect {...binding} value={preferences.subtitleSize} onValueChange={value => update({ subtitleSize: Number(value) })}>{[75,100,125,150].map(size => <option key={size} value={size}>{size}%</option>)}</SettingsSelect>}</SettingRow>
      <SettingRow title="Font">{binding => <SettingsSelect {...binding} value={preferences.subtitleFont} onValueChange={subtitleFont => update({ subtitleFont })}>{subtitleFonts.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</SettingsSelect>}</SettingRow>
      <SettingRow title="Weight">{binding => <SettingsSelect {...binding} value={preferences.subtitleWeight} onValueChange={value => update({ subtitleWeight: Number(value) })}>{subtitleWeights.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</SettingsSelect>}</SettingRow>
      <SettingRow title="Outline">{binding => <SettingsSelect {...binding} value={preferences.subtitleOutline} onValueChange={subtitleOutline => update({ subtitleOutline })}>{subtitleOutlines.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</SettingsSelect>}</SettingRow>
    </SettingsCard>
    <SettingsCard>
      <SettingRow title="Background opacity">{binding => <SettingsSelect {...binding} value={preferences.subtitleBackground} onValueChange={value => update({ subtitleBackground: Number(value) })}>{[0,25,50,75,100].map(size => <option key={size} value={size}>{size === 0 ? 'None' : size + '%'}</option>)}</SettingsSelect>}</SettingRow>
      <SettingRow title="Reset appearance"><SettingsButton onClick={() => update({ subtitleSize: defaultPreferences.subtitleSize, subtitleFont: defaultPreferences.subtitleFont, subtitleWeight: defaultPreferences.subtitleWeight, subtitleOutline: defaultPreferences.subtitleOutline, subtitleBackground: defaultPreferences.subtitleBackground })}><RotateCcw size={15} aria-hidden="true" />Reset</SettingsButton></SettingRow>
    </SettingsCard>
  </>;
}
