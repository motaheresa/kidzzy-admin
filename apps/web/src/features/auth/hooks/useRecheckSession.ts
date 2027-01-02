import { refreshSession } from '@/lib/http';
import { useApiMutation, useQueryClient } from '@/lib/query';
import { authKeys } from '../api/auth.keys';

/**
 * Asks again whether the account may work now (SCRUM-89): refreshes the session, so the new access
 * token carries the current status (the admin may have activated the account), then reads the
 * user again. An activated instructor then gets in at once, without waiting up to 15 minutes for
 * the token to expire. A refresh the API refuses signs the user out, like any expired session.
 */
export function useRecheckSession() {
  const queryClient = useQueryClient();
  return useApiMutation<void, void>({
    mutationFn: async () => {
      await refreshSession();
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: authKeys.me() }),
  });
}
