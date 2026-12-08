import { ChoiceSelect } from './ChoiceSelect';
import { accountStatuses, type AccountStatus } from '../shared/account';
import type { Anime } from './catalog';
import { useAccount } from './AccountContext';

export const listStatusLabels: Record<AccountStatus, string> = {
  CURRENT: 'Watching', PLANNING: 'Planning', COMPLETED: 'Completed',
  DROPPED: 'Dropped', PAUSED: 'Paused', REPEATING: 'Rewatching',
};

export function ListStatus({ anime, compact = false }: { anime: Anime; compact?: boolean }) {
  const { statusFor, setStatus, loading } = useAccount();
  const status = statusFor(anime);
  return <div className={`list-status${compact ? ' list-status-compact' : ''}`}>
    <ChoiceSelect variant="status" aria-label={`List status for ${anime.title}`} value={status ?? ''} disabled={loading}
      placeholder="Add to list"
      options={[...accountStatuses.map(value => ({ value, label: listStatusLabels[value] })), ...(status ? [{ value: '', label: 'Remove from list', destructive: true }] : [])]}
      onValueChange={value => setStatus(anime, accountStatuses.find(status => status === value) ?? null)} />
  </div>;
}
