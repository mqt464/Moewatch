import { TextMotion } from './TextMotion';
import { Menu, MenuPopup } from './ActionMenu';
import { useEffect, useId, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Download, ExternalLink, Info, LogIn, LogOut, Settings2, UserRound } from 'lucide-react';
import { useAccount } from './AccountContext';
import { installDesktopUpdate, useDesktopUpdates } from './settings/DesktopUpdates';

export function ProfileMenu() {
  const { user, configured, loading, signingIn, login, logout } = useAccount();
  const { available, busy } = useDesktopUpdates();
  const updateDescription = useId();
  const [failedAvatar, setFailedAvatar] = useState('');
  const avatar = user?.avatar && user.avatar !== failedAvatar ? <img src={user.avatar} alt="" referrerPolicy="no-referrer" onError={() => setFailedAvatar(user.avatar)} /> : <UserRound aria-hidden="true" size={20} strokeWidth={1.5} />;
  const [open, setOpen] = useState(false);
  const location = useLocation();

  useEffect(() => setOpen(false), [location]);
  return <div className="profile-container"><Menu.Root modal={false} open={open} onOpenChange={setOpen}>
    <Menu.Trigger className="profile-button" aria-label="Profile menu" aria-describedby={available ? updateDescription : undefined}>{avatar}{available && <span className="profile-update-dot" aria-hidden="true" />}</Menu.Trigger>
    {available && <span id={updateDescription} className="sr-only">Update available</span>}
    <MenuPopup aria-label="Profile" align="end" sideOffset={12}>
      <Menu.Item nativeButton render={<button />} disabled={!!user || loading || !configured || signingIn} className={user || loading || !configured || signingIn ? 'is-dimmed' : undefined} onClick={() => { if (!user && !loading && configured && !signingIn) login(); }}><LogIn aria-hidden="true" size={16} /><TextMotion kind="action">{signingIn ? 'Signing in' : 'Sign in'}</TextMotion></Menu.Item>
      {user ? <Menu.LinkItem href={`https://anilist.co/user/${encodeURIComponent(user.name)}`} target="_blank" rel="noreferrer"><ExternalLink aria-hidden="true" size={16} />AniList profile</Menu.LinkItem> : <Menu.Item disabled className="is-dimmed"><ExternalLink aria-hidden="true" size={16} />AniList profile</Menu.Item>}
      <Menu.Separator />
      <Menu.LinkItem render={<Link to="/settings" />}><Settings2 aria-hidden="true" size={16} />Settings</Menu.LinkItem>
      <Menu.LinkItem render={<Link to="/settings/about" />}><Info aria-hidden="true" size={16} />About</Menu.LinkItem>
      {available && <>
        <Menu.Item nativeButton render={<button />} closeOnClick={false} className="profile-menu-update" disabled={busy} onClick={() => { if (!busy) void installDesktopUpdate(); }}><Download aria-hidden="true" size={16} />{busy ? 'Installing update...' : 'Install update'}</Menu.Item>
      </>}
      <Menu.Separator />
      <Menu.Item nativeButton render={<button />} disabled={!user || loading} className={`is-destructive${!user || loading ? ' is-dimmed' : ''}`} onClick={() => { if (user && !loading) { setOpen(false); void logout(); } }}><LogOut aria-hidden="true" size={16} />Sign out</Menu.Item>
    </MenuPopup>
  </Menu.Root></div>;
}
