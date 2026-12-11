import { CalendarMonthPicker } from '../../src/CalendarMonthPicker';
import { EpisodeRange } from '../../src/EpisodeRange';
import { PlayerChoice } from '../../src/playback/PlayerChoice';
import { ChoiceSelect } from '../../src/ChoiceSelect';
import './text-motion.css';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { PreferencesProvider, usePreferences } from '../../src/PreferencesContext';
import { TextMotion } from '../../src/TextMotion';
import { SettingsButton, SettingsCard, SettingRow, SettingsSelect, SettingsSlider, SettingsToggle, SettingsCopyButton } from '../../src/settings/controls';

function Demo() {
 const { preferences, update } = usePreferences();
 const [date, setDate] = useState(new Date(2026, 11, 1));
 const [range, setRange] = useState(0);
 const [audio, setAudio] = useState('sub');
 const [status, setStatus] = useState('Watching');
 const [selection, setSelection] = useState('English');
 const [size, setSize] = useState('100');
 const [step, setStep] = useState(0);
 const [volume, setVolume] = useState(50);
 const actions = ['Sync now', 'Syncing...', 'Synced', 'Retry'];
 return <>
  <p>Change an option or press Replay changes. These examples use the app's components and timings.</p>
  <h2>Calendar, episodes, lists and player menus</h2>
  <div className="app-motion-examples">
   <div className="app-motion-example"><span>Calendar month and year</span><CalendarMonthPicker date={date} onChange={setDate} /></div>
   <div className="app-motion-example"><span>Episode ranges</span><EpisodeRange episodes={Array.from({ length: 96 }, (_, index) => index + 1)} page={range} change={setRange} jump={episode => setRange(Math.floor((episode - 1) / 24))} /></div>
   <div className="app-motion-example"><span>List status</span><ChoiceSelect aria-label="List status" variant="status" value={status} onValueChange={setStatus} options={['Watching','Planning','Completed','Paused'].map(value => ({ value, label: value }))} /></div>
   <div className="app-motion-example"><PlayerChoice label="Audio" value={audio} onChange={setAudio} options={[{ value: 'sub', label: 'Subbed' }, { value: 'dub', label: 'Dubbed' }]} /></div>
  </div>
  <SettingsCard>
   <SettingRow title="Reduced motion">{binding => <SettingsToggle {...binding} checked={preferences.reduceMotion} onChange={reduceMotion => update({ reduceMotion })} />}</SettingRow>
   <SettingRow title="Reduce text motion">{binding => <SettingsToggle {...binding} checked={preferences.reduceMotion || preferences.reduceTextMotion} disabled={preferences.reduceMotion} onChange={reduceTextMotion => update({ reduceTextMotion })} />}</SettingRow>
  </SettingsCard>
  <h2>Settings controls</h2>
  <SettingsCard>
   <SettingRow title="Word replacement, 130ms">{binding => <SettingsSelect {...binding} value={selection} onValueChange={setSelection}>{['English','Romaji','Subbed','Dubbed'].map(value => <option key={value} value={value}>{value}</option>)}</SettingsSelect>}</SettingRow>
   <SettingRow title="Numeric selection, 130ms">{binding => <SettingsSelect {...binding} value={size} onValueChange={setSize}>{['75','100','125','150'].map(value => <option key={value} value={value}>{value}%</option>)}</SettingsSelect>}</SettingRow>
   <SettingRow title="Action label, 160ms"><SettingsButton onClick={() => setStep(value => value + 1)}>{actions[step % actions.length]}</SettingsButton></SettingRow>
   <SettingRow title="Copy confirmation, 160ms"><SettingsCopyButton text="Moewatch text motion" /></SettingRow>
   <SettingRow title="Numeric readout, 130ms">{binding => <SettingsSlider {...binding} value={volume} unit="%" onChange={setVolume} />}</SettingRow>
   <SettingRow title="Action feedback" feedback={{ kind: step % 2 ? 'pending' : 'success', message: step % 2 ? 'Saving...' : 'Saved.' }}><SettingsButton onClick={() => setStep(value => value + 1)}>Replay changes</SettingsButton></SettingRow>
  </SettingsCard>
  <h2>More changing text</h2>
  <SettingsCard>
   <SettingRow title="Search results"><TextMotion>{step % 2 ? '8 Results for "Frieren"' : 'Browse anime'}</TextMotion></SettingRow>
   <SettingRow title="Continue watching"><TextMotion kind="number">{step % 2 ? 'Episode 12, 8 minutes left' : 'Episode 11, 3 minutes left'}</TextMotion></SettingRow>
   <SettingRow title="Watch and resume actions"><TextMotion kind="action">{step % 2 ? 'Resume episode 12' : 'Watch episode 1'}</TextMotion></SettingRow>
   <SettingRow title="Downloads, storage and likes"><TextMotion kind="number">{step % 2 ? '75%' : '24%'}</TextMotion></SettingRow>
   <SettingRow title="Replies and synopsis"><TextMotion>{step % 2 ? 'Hide replies' : '3 replies'}</TextMotion></SettingRow>
   <SettingRow title="Discussion pages and party readiness"><TextMotion kind="number">{step % 2 ? '3/4' : '1/4'}</TextMotion></SettingRow>
  </SettingsCard>
 </>;
}
createRoot(document.getElementById('root')!).render(<StrictMode><PreferencesProvider><Demo /></PreferencesProvider></StrictMode>);
