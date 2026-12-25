import '../theme/fonts.css';
import { navigate, usePathname } from '../shared/navigation';
import { SessionProvider, useSession } from '../shared/session/SessionContext';
import { SessionExpiredModal } from '../shared/ui/SessionExpiredModal';
import { SlowServerNotice } from '../shared/ui/SlowServerNotice';
import { ToastProvider } from '../shared/ui/Toast';
import { AppShell } from './AppShell';
import { LOGIN_PATH } from './guard';
import { RouteView } from './RouteView';

function ExpiredGate() {
  const { state } = useSession();
  const path = usePathname();
  if (state.status !== 'expired') return null;
  return <SessionExpiredModal onSignIn={() => navigate(`${LOGIN_PATH}?next=${encodeURIComponent(path)}`)} />;
}

export function App() {
  return (
    <SessionProvider>
      <ToastProvider>
        <AppShell>
          <RouteView />
        </AppShell>
        <ExpiredGate />
        <SlowServerNotice />
      </ToastProvider>
    </SessionProvider>
  );
}
