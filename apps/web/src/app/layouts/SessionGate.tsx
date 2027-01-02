import type { ReactNode } from 'react';
import type { Me } from '@kidzzy/shared';
import { Navigate, Outlet, useLocation } from 'react-router';
import { Button, FullScreenMessage } from '@/components/ui';
import { LogoutButton, useRecheckSession, useSession } from '@/features/auth';
import { EVALUATION_PATH, evaluationPathFor, loginPathFor } from '@/lib/routing';

/**
 * The check every signed-in screen needs, whatever frame it is shown in (the app shell or the
 * reports workspace). It asks GET /auth/me (useSession):
 * - while it loads: a full-screen loader, so the login form never flashes for a signed-in user;
 * - signed in while the account is on the waiting list (SCRUM-89): only a full-screen message with
 *   "refresh" and "log out". The API refuses every other route anyway (403 ACCOUNT_WAITING);
 * - signed in with an evaluation to write (US-42): only the evaluation screen, with returnTo = the
 *   page they asked for. The API refuses every other route anyway (403 EVALUATION_REQUIRED);
 * - signed in: `children(me)`, the frame around the screen;
 * - signed out (null): the login page, with returnTo = the current path and query;
 * - the check failed (network, server): an error with "try again", because an outage is not a
 *   reason to sign the user out.
 */
export function SessionGate({ children }: { children: (me: Me) => ReactNode }) {
  const session = useSession();
  const location = useLocation();

  if (session.isPending) return <FullScreenMessage busy title="جاري التحميل" />;

  if (session.data) {
    // The waiting list comes first (SCRUM-89): nothing else is open to the account.
    if (session.data.status === 'waiting') return <WaitingScreen />;
    // Then an evaluation to write (US-42). /auth/me counts it from the database, so the
    // screen opens at once, without waiting for the access token to be refreshed.
    if (session.data.pendingEvaluations > 0 && location.pathname !== EVALUATION_PATH) {
      return <Navigate to={evaluationPathFor(location)} replace />;
    }
    return <>{children(session.data)}</>;
  }

  if (session.data === null) return <Navigate to={loginPathFor(location)} replace />;

  return (
    <FullScreenMessage
      title={session.error?.message ?? 'حصلت مشكلة، جرب تاني'}
      description="بياناتك محفوظة، جرب تاني بعد شوية."
    >
      <Button onClick={() => void session.refetch()}>جرب تاني</Button>
    </FullScreenMessage>
  );
}

/**
 * SessionGate as a layout route with no frame of its own: put it above a RequirePermission and a
 * frame that is not the app shell (the reports workspace), so the permission is only checked once
 * the session is known, and a signed-out user is sent to the login page and not to "forbidden".
 */
export function SessionGateLayout() {
  return <SessionGate>{() => <Outlet />}</SessionGate>;
}

/**
 * What a waiting account sees (SCRUM-89). "تحديث" refreshes the session and reads the user again,
 * so an instructor the admin has just activated gets in at once.
 */
function WaitingScreen() {
  const recheck = useRecheckSession();
  return (
    <FullScreenMessage
      title="حسابك في قايمة الانتظار"
      description="الأدمن هيفعّل حسابك لما يكون في شغل ليك. لما يفعله دوس تحديث."
    >
      <div className="flex flex-wrap justify-center gap-2">
        <Button loading={recheck.isPending} onClick={() => recheck.mutate()}>
          تحديث
        </Button>
        <LogoutButton />
      </div>
    </FullScreenMessage>
  );
}
