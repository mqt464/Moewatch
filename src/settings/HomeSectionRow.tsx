import { homeRowNames } from '../HomeEditing';
import { type HomeLayout, type HomeRowId } from '../homeLayout';
import { useReorder } from './useReorder';
import { GripVertical } from 'lucide-react';
import { SettingRow, SettingsToggle } from './controls';

export function HomeSectionRow({ id, layout, onChange }: { id: HomeRowId; layout: HomeLayout; onChange: (layout: HomeLayout) => void }) {
  const order = layout.order;
  const { row, announcement, handlers } = useReorder(id, order, homeRowNames[id], next => onChange({ ...layout, order: next }));
  return <div ref={row} className="provider-priority-row" data-home-section={id} data-reorder-id={id}>
    <SettingRow title={<span className="settings-provider-name">
      <button className="provider-drag-handle home-section-drag-handle" aria-label={`Reorder ${homeRowNames[id]}, position ${order.indexOf(id) + 1} of ${order.length}`}
        {...handlers}>
        <GripVertical size={20} aria-hidden="true" />
      </button>{homeRowNames[id]}</span>}>
      <SettingsToggle aria-label={'Show ' + homeRowNames[id]} checked={!layout.hidden.includes(id)} onChange={show => onChange({ ...layout, hidden: show ? layout.hidden.filter(row => row !== id) : [...layout.hidden, id] })} />
    </SettingRow>
    <span className="provider-announcement" role="status">{announcement}</span>
  </div>;
}
