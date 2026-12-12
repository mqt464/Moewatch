import type { ReactElement } from 'react';
import { Check, ChevronRight, ExternalLink, ListChecks } from 'lucide-react';
import { ContextMenu, Menu, MenuPopup } from './ActionMenu';
import { FavouriteButton } from './FavouriteButton';
import { useAccount } from './AccountContext';
import { listStatusLabels } from './ListStatus';
import { accountStatuses } from '../shared/account';
import type { Anime } from './catalog';

export function AnimeMenu({ anime, children }: { anime: Anime; children: ReactElement }) {
  const { statusFor, setStatus, loading } = useAccount();
  const status = statusFor(anime);
  return <ContextMenu.Root>
    <ContextMenu.Trigger render={children} onKeyDown={event => {
      if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
      event.preventDefault();
      const target = event.target instanceof HTMLElement ? event.target : event.currentTarget;
      const bounds = target.getBoundingClientRect();
      target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: bounds.left, clientY: bounds.bottom }));
    }} />
    <MenuPopup context aria-label={`Actions for ${anime.title}`}>
      <Menu.SubmenuRoot>
        <Menu.SubmenuTrigger disabled={loading}><ListChecks size={16} aria-hidden="true" />Set status<span className="action-menu-trailing"><ChevronRight size={16} aria-hidden="true" /></span></Menu.SubmenuTrigger>
        <MenuPopup side="right" align="start" aria-label="Set status">
          <Menu.RadioGroup value={status ?? ''} onValueChange={value => setStatus(anime, accountStatuses.find(status => status === value) ?? null)}>
            {accountStatuses.map(value => <Menu.RadioItem closeOnClick key={value} value={value}>{listStatusLabels[value]}<span className="action-menu-trailing"><Menu.RadioItemIndicator><Check size={15} aria-hidden="true" /></Menu.RadioItemIndicator></span></Menu.RadioItem>)}
          </Menu.RadioGroup>
          {status && <><Menu.Separator /><Menu.Item className="is-destructive" onClick={() => setStatus(anime, null)}>Remove from list</Menu.Item></>}
        </MenuPopup>
      </Menu.SubmenuRoot>
      <FavouriteButton mediaId={anime.id} menu />
      <Menu.Separator />
      <Menu.LinkItem href={`https://anilist.co/anime/${anime.id}`} target="_blank" rel="noreferrer"><ExternalLink size={16} aria-hidden="true" />Open AniList page</Menu.LinkItem>
    </MenuPopup>
  </ContextMenu.Root>;
}
