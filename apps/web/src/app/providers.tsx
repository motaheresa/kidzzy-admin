import { ErrorCode } from '@kidzzy/shared';
import { QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { authKeys, markSignedOut } from '@/features/auth';
import { isAppError } from '@/lib/errors';
import { onSessionExpired } from '@/lib/http';
import { createQueryClient, type QueryClient } from '@/lib/query';

/**
 * App-wide providers. One QueryClient per app instance, created once (useState), so a
 * re-render never throws the cache away and each test render starts empty. Tests may pass
 * their own client.
 *
 * When the network layer reports that the session expired (the refresh token was refused),
 * the session becomes null. Nothing navigates here: the protected layout sees null and sends
 * the user to /login with returnTo, and the public layout simply shows the login form.
 *
 * When any query or mutation answers 403 EVALUATION_REQUIRED (an evaluation was asked for while
 * this screen was open) or ACCOUNT_WAITING (the admin moved the account to the waiting list), the
 * session is read again: its fields then open the evaluation screen (US-42) or the waiting screen
 * (SCRUM-89).
 */
export function AppProviders({
  children,
  queryClient: provided,
}: {
  children: ReactNode;
  queryClient?: QueryClient;
}) {
  const [queryClient] = useState(() => provided ?? createQueryClient());

  useEffect(() => onSessionExpired(() => markSignedOut(queryClient)), [queryClient]);

  useEffect(() => {
    const onError = (error: unknown) => {
      // A gate the token says is closed: refetch the user, whose fields open the right screen.
      if (
        isAppError(error) &&
        (error.code === ErrorCode.EvaluationRequired || error.code === ErrorCode.AccountWaiting)
      ) {
        void queryClient.invalidateQueries({ queryKey: authKeys.me() });
      }
    };
    const stopQueries = queryClient.getQueryCache().subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'error') onError(event.action.error);
    });
    const stopMutations = queryClient.getMutationCache().subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'error') onError(event.action.error);
    });
    return () => {
      stopQueries();
      stopMutations();
    };
  }, [queryClient]);

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
