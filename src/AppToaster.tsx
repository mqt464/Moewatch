import { Toaster } from 'sonner';
import './notifications.css';

export function AppToaster() {
  return <Toaster className="app-toaster" theme="dark" position="bottom-right"
    duration={6000} visibleToasts={3} containerAriaLabel="Notifications"
    offset={{ bottom: 'max(24px, env(safe-area-inset-bottom))', right: 'max(24px, env(safe-area-inset-right))' }}
    mobileOffset={{ bottom: 'max(16px, env(safe-area-inset-bottom))', left: 'max(16px, env(safe-area-inset-left))', right: 'max(16px, env(safe-area-inset-right))' }} />;
}
