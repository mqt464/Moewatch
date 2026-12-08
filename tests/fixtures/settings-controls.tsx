import { ChoiceSelect } from '../../src/ChoiceSelect';
import { HomeSectionRow } from '../../src/settings/HomeSectionRow';
import { defaultHomeLayout } from '../../src/homeLayout';
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../src/styles.css';
import { SettingRow, SettingsButton, SettingsCard, SettingsInput, SettingsNotice, SettingsSection, SettingsSelect, SettingsSlider, SettingsToggle } from '../../src/settings/controls';

function Fixture() {
  const [details, setDetails] = useState<string[]>(['first']);
  const [layout, setLayout] = useState(defaultHomeLayout);
  const [enabled, setEnabled] = useState(false);
  const [volume, setVolume] = useState(50);
  const [name, setName] = useState('');
  const [select, setSelect] = useState('first');
  const [status, setStatus] = useState('');
  const options = [{ value: 'first', label: 'First' }, { value: 'second', label: 'Second' }];
  return <main className="settings-layout"><div /><div className="settings-content"><h1>Settings controls</h1><SettingsSection title="Inputs"><SettingsCard>
    <SettingRow title="Toggle" description="Toggle description.">{binding => <SettingsToggle {...binding} checked={enabled} onChange={setEnabled} />}</SettingRow>
    <SettingRow title="Slider">{binding => <SettingsSlider {...binding} value={volume} unit="%" onChange={setVolume} />}</SettingRow>
    <SettingRow title="Dropdown">{binding => <SettingsSelect {...binding} value={select} onValueChange={setSelect}>{options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}<option value="unavailable" disabled>Unavailable</option></SettingsSelect>}</SettingRow>
    <SettingRow title="Multiple choices">{binding => <ChoiceSelect {...binding} multiple variant="settings" value={details} options={options} onValueChange={setDetails} />}</SettingRow>
    <div className="provider-priority-list">{layout.order.map(id => <HomeSectionRow key={id} id={id} layout={layout} onChange={setLayout} />)}</div>
    <SettingRow title="Disabled dropdown">{binding => <SettingsSelect {...binding} disabled value="first" onValueChange={() => {}}><option value="first">First</option></SettingsSelect>}</SettingRow>
    <SettingRow title="Name">{binding => <SettingsInput {...binding} value={name} onChange={event => setName(event.target.value)} />}</SettingRow>
    <SettingRow title="Disabled toggle">{binding => <SettingsToggle {...binding} checked disabled onChange={() => {}} />}</SettingRow>
    <SettingRow title="Disabled input">{binding => <SettingsInput {...binding} disabled value="Unavailable" />}</SettingRow>
    <SettingRow title="Action"><SettingsButton onClick={() => setStatus('Action complete')}>Run action</SettingsButton></SettingRow>
  </SettingsCard></SettingsSection>{status && <SettingsNotice>{status}</SettingsNotice>}</div></main>;
}

createRoot(document.getElementById('root')!).render(<Fixture />);
