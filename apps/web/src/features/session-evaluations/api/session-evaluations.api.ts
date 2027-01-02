import { http } from '@/lib/http';
import type {
  Page,
  Session,
  SessionEvaluation,
  SessionEvaluationListParams,
  SessionEvaluationSummary,
} from '../types';

// The session evaluation endpoints (openapi.yaml, tag Session evaluations). Components never call
// them; the hooks do.

export const SESSION_EVALUATIONS_PAGE_SIZE = 20;

/** GET /session-evaluations: one page, newest recording first, with the filters that are set. */
export function listSessionEvaluations(
  params: SessionEvaluationListParams,
  signal?: AbortSignal,
): Promise<Page<SessionEvaluationSummary>> {
  const query = new URLSearchParams({
    page: String(params.page),
    pageSize: String(SESSION_EVALUATIONS_PAGE_SIZE),
  });
  for (const key of ['instructorId', 'groupId', 'sessionId', 'from', 'to', 'band'] as const) {
    const value = params[key];
    if (value) query.set(key, value);
  }
  if (params.linked !== undefined) query.set('linked', String(params.linked));
  return http.get<Page<SessionEvaluationSummary>>(`/session-evaluations?${query.toString()}`, {
    signal,
  });
}

/** GET /session-evaluations/{id}: both reports and the criteria. */
export function getSessionEvaluation(id: string, signal?: AbortSignal): Promise<SessionEvaluation> {
  return http.get<SessionEvaluation>(`/session-evaluations/${encodeURIComponent(id)}`, { signal });
}

/** POST /session-evaluations/{id}/link: the admin links it to a Held session by hand. */
export function linkSessionEvaluation(id: string, sessionId: string): Promise<SessionEvaluation> {
  return http.post<SessionEvaluation>(`/session-evaluations/${encodeURIComponent(id)}/link`, {
    sessionId,
  });
}

/** GET /sessions?groupId&status=held: the Held sessions of a group to link to, newest first. */
export async function listHeldSessions(groupId: string, signal?: AbortSignal): Promise<Session[]> {
  const query = new URLSearchParams({ groupId, status: 'held', pageSize: '100' });
  const page = await http.get<Page<Session>>(`/sessions?${query.toString()}`, { signal });
  return [...page.data].sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt));
}
