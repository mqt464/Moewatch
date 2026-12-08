import { useReorder } from './useReorder';
import { GripVertical } from 'lucide-react';
import type { ProviderId, ProviderHealth, ProviderHealthCheck } from '../../shared/api';
import { providerIcons, providerNames } from '../api';
import { SettingRow } from './controls';

function HealthIndicator({ label, check }: { label: string; check: ProviderHealthCheck }) {
  const names = { checking: 'Checking', working: 'Working', failed: 'Failed', blocked: 'Blocked', unreachable: 'Unreachable', unknown: 'Unknown', unconfigured: 'Not configured' };
  const description = `${label}: ${names[check.status]}. ${check.detail}${check.checkedAt ? ` Last checked ${new Date(check.checkedAt).toLocaleString()}.` : ''}`;
  return <span className="provider-health-indicator" title={description}>
    <span className="sr-only">{label}</span>
    <span className={`provider-status-bars provider-status-${check.status}`} role="img" aria-label={description}>{Array.from({ length: 6 }, (_, index) => <i key={index} aria-hidden="true" />)}</span>
  </span>;
}

export function ProviderRow({ id, order, status, health, note, onChange }: { id: ProviderId; order: ProviderId[]; status: 'checking' | 'unknown' | 'configured' | 'unavailable'; health?: ProviderHealth; note?: string; onChange: (order: ProviderId[]) => void }) {
  const { row, announcement, handlers } = useReorder(id, order, providerNames[id], onChange);
  const pending: ProviderHealthCheck = { status: status === 'checking' ? 'checking' : 'unknown', detail: status === 'checking' ? 'Waiting for health checks.' : 'No current health result. Configuration alone does not establish health.', checkedAt: null };
  return <div ref={row} className="provider-priority-row" data-provider-id={id} data-reorder-id={id}>
    <SettingRow description={note} title={<span className="settings-provider-name">
      <button className="provider-drag-handle" aria-label={`Reorder ${providerNames[id]}, position ${order.indexOf(id) + 1} of ${order.length}`}
        {...handlers}>
        <img draggable={false} src={providerIcons[id]} alt="" width={20} height={20} /><GripVertical size={20} aria-hidden="true" />
      </button>{providerNames[id]}</span>}>
      <span className="provider-health"><HealthIndicator label="API" check={health?.integration || pending} /><HealthIndicator label="Site" check={health?.site || pending} /></span>
    </SettingRow>
    <span className="provider-announcement" role="status">{announcement}</span>
  </div>;
}

