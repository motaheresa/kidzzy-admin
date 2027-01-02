import type {
  Page,
  Session,
  SessionEvaluation,
  SessionEvaluationBand,
  SessionEvaluationSummary,
} from '@kidzzy/shared';

/** The API's session evaluation shapes (openapi.yaml, tag Session evaluations). */
export type { Page, Session, SessionEvaluation, SessionEvaluationBand, SessionEvaluationSummary };

/** One page of the admin's list, as kept in the URL. */
export interface SessionEvaluationListParams {
  page: number;
  instructorId?: string;
  groupId?: string;
  sessionId?: string;
  /** Academy-local dates, YYYY-MM-DD. */
  from?: string;
  to?: string;
  band?: SessionEvaluationBand;
  linked?: boolean;
}
