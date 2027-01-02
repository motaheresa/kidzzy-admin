import { toast } from 'sonner';
import { useApiMutation, useApiQuery, useQueryClient } from '@/lib/query';
import {
  getSessionEvaluation,
  linkSessionEvaluation,
  listHeldSessions,
  listSessionEvaluations,
} from '../api/session-evaluations.api';
import { sessionEvaluationKeys } from '../api/session-evaluations.keys';
import type { SessionEvaluation, SessionEvaluationListParams } from '../types';

/** One page of the admin's list; the previous page stays while the next one loads. */
export function useSessionEvaluations(params: SessionEvaluationListParams, enabled = true) {
  return useApiQuery({
    queryKey: sessionEvaluationKeys.list(params),
    queryFn: ({ signal }) => listSessionEvaluations(params, signal),
    placeholderData: (previous) => previous,
    enabled,
    meta: { errorHandling: 'local' },
  });
}

export function useSessionEvaluation(id: string) {
  return useApiQuery({
    queryKey: sessionEvaluationKeys.detail(id),
    queryFn: ({ signal }) => getSessionEvaluation(id, signal),
    meta: { errorHandling: 'local' },
  });
}

/** The Held sessions of a group, for the link dialog; asked for only once a group is chosen. */
export function useHeldSessions(groupId: string) {
  return useApiQuery({
    queryKey: sessionEvaluationKeys.heldSessions(groupId),
    queryFn: ({ signal }) => listHeldSessions(groupId, signal),
    enabled: groupId !== '',
    meta: { errorHandling: 'local' },
  });
}

/** Linking by hand. The dialog shows the error; on success the detail and the lists refresh. */
export function useLinkSessionEvaluation(id: string) {
  const queryClient = useQueryClient();
  return useApiMutation<SessionEvaluation, string>({
    mutationFn: (sessionId) => linkSessionEvaluation(id, sessionId),
    meta: { errorHandling: 'local' },
    onSuccess: async (evaluation) => {
      queryClient.setQueryData(sessionEvaluationKeys.detail(id), evaluation);
      await queryClient.invalidateQueries({ queryKey: sessionEvaluationKeys.lists() });
      toast.success('التقييم اتربط بالحصة');
    },
  });
}
