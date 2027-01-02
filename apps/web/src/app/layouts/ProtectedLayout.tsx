import { KeyRoundIcon } from 'lucide-react';
import { Link, Outlet } from 'react-router';
import { Button } from '@/components/ui';
import { usePermissions } from '@/features/auth';
import { EnableNotifications, NotificationBell, PushProvider } from '@/features/notifications';
import { CHANGE_PASSWORD_PATH } from '@/lib/routing';
import { AppNav } from './AppNav';
import { BrandHeader } from './BrandHeader';
import { SessionGate } from './SessionGate';

/**
 * Wraps every screen that needs a signed-in user, in the app shell: SessionGate decides who gets
 * in (loader, evaluation, login, retry), and the shell is the header with the logo, the academy
 * and the navigation around the screen. While an evaluation must be written (US-42) only the
 * evaluation screen shows, with no navigation.
 */
export function ProtectedLayout() {
  return (
    <SessionGate>
      {(me) => {
        // An evaluation to write is a gate: it shows only its own screen.
        const gated = me.pendingEvaluations > 0;
        return (
          <PushProvider>
            <div className="flex min-h-dvh flex-col">
              <header
                data-print="hide"
                className="sticky top-0 z-10 border-b border-border bg-surface/95 backdrop-blur"
              >
                <div className="mx-auto flex h-16 w-full max-w-5xl items-center gap-3 px-4">
                  <BrandHeader title="كيدزي كودرز" subtitle={me.academy.name} />
                  {!gated && (
                    <div className="ms-auto flex shrink-0 items-center gap-1">
                      <EnableNotifications />
                      <NotificationBell />
                      <ChangePasswordLink />
                    </div>
                  )}
                </div>
                {!gated && <AppNav />}
              </header>
              <div className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:py-8">
                <Outlet />
              </div>
            </div>
          </PushProvider>
        );
      }}
    </SessionGate>
  );
}

/**
 * The way to the change-password screen, only for account.change_password: the admin changes
 * their own password, and an instructor's is set by the admin (ADR-0018). The web only hides it;
 * the API refuses the change without the permission.
 */
function ChangePasswordLink() {
  const { can } = usePermissions();
  if (!can('account.change_password')) return null;
  return (
    <Button asChild variant="ghost" size="icon" className="sm:w-auto sm:px-4">
      <Link to={CHANGE_PASSWORD_PATH} title="تغيير كلمة السر">
        <KeyRoundIcon aria-hidden="true" />
        <span className="sr-only sm:not-sr-only">تغيير كلمة السر</span>
      </Link>
    </Button>
  );
}
