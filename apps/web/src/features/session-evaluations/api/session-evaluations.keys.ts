import type { SessionEvaluationListParams } from '../types';

// Query keys of the session-evaluations feature, built in one place so a key is never retyped.
export const sessionEvaluationKeys = {
  all: ['session-evaluations'] as const,
  lists: () => [...sessionEvaluationKeys.all, 'list'] as const,
  list: (params: SessionEvaluationListParams) =>
    [...sessionEvaluationKeys.lists(), params] as const,
  detail: (id: string) => [...sessionEvaluationKeys.all, 'detail', id] as const,
  heldSessions: (groupId: string) =>
    [...sessionEvaluationKeys.all, 'held-sessions', groupId] as const,
};
