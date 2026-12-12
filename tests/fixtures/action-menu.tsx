import { createRoot } from 'react-dom/client';
import { useState } from 'react';
import { Menu, MenuPopup } from '../../src/ActionMenu';
import '../../src/motion';
import '../../src/styles.css';

function Fixture() {
  const [mode, setMode] = useState(new URLSearchParams(location.search).get('data') || 'demo');
  const labels = mode === 'worst' ? ['Benachrichtigungseinstellungen', 'Paramètres de confidentialité et de sécurité', 'Đặng Thị Ngọc Hân', '王秀英', 'Unavailable'] : mode === 'empty' ? [] : mode === 'one' ? ['Watching'] : ['Watching', 'Planning', 'Completed'];
  return <div style={{ padding: 16 }}>
    <Menu.Root><Menu.Trigger>Open menu</Menu.Trigger><MenuPopup aria-label="Fixture">
      <Menu.SubmenuRoot><Menu.SubmenuTrigger>Set status</Menu.SubmenuTrigger><MenuPopup side="right" aria-label="Set status">
        {labels.length ? labels.map(label => <Menu.Item key={label} disabled={label === 'Unavailable'}>{label}</Menu.Item>) : <Menu.Item disabled>No statuses available</Menu.Item>}
      </MenuPopup></Menu.SubmenuRoot>
      <Menu.Item>Add to favourites</Menu.Item>
    </MenuPopup></Menu.Root>
    <div style={{ position: 'fixed', bottom: 16, left: '50%', transform: 'translateX(-50%)', display: 'flex', background: '#444', borderRadius: 8, padding: 4 }}>
      {['demo', 'worst', 'empty', 'one'].map(value => <button key={value} style={{ background: mode === value ? 'white' : 'transparent', color: mode === value ? '#111' : 'white', padding: 8 }} onClick={() => { setMode(value); history.replaceState(null, '', `?data=${value}`); }}>{value === 'demo' ? 'Demo data' : value === 'worst' ? 'Worst case' : value}</button>)}
    </div>
  </div>;
}
createRoot(document.getElementById('root')!).render(<Fixture />);
