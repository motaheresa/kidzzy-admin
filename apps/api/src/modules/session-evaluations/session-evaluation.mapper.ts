import type {
  SessionEvaluation,
  SessionEvaluationCriterion,
  SessionEvaluationSummary,
} from '@kidzzy/shared';
import type {
  SessionEvaluationRow,
  SessionEvaluationSummaryRow,
} from './session-evaluation.repository';

/** openapi.yaml: SessionEvaluationSummary. */
export function toSessionEvaluationSummary(
  row: SessionEvaluationSummaryRow,
): SessionEvaluationSummary {
  return {
    id: row.id,
    meetCode: row.meetCode,
    recordedAt: row.recordedAt.toISOString(),
    score: row.score,
    band: row.band,
    session: row.session
      ? {
          id: row.session.id,
          scheduledAt: row.session.scheduledAt.toISOString(),
          sessionNumber: row.session.sessionNumber,
          group: { id: row.session.group.id, name: row.session.group.name },
        }
      : null,
    instructor: row.instructor ? { id: row.instructor.id, name: row.instructor.name } : null,
    linkedManually: row.linkedManually,
  };
}

/** openapi.yaml: SessionEvaluation. The criteria were validated on the way in (the intake DTO). */
export function toSessionEvaluation(row: SessionEvaluationRow): SessionEvaluation {
  return {
    ...toSessionEvaluationSummary(row),
    criteria: (row.criteria as unknown as SessionEvaluationCriterion[]).map((criterion) => ({
      name: criterion.name,
      weight: criterion.weight,
      score: criterion.score,
    })),
    adminReport: row.adminReport,
    instructorReport: row.instructorReport,
    recordingUrl: row.recordingUrl,
    linkedAt: row.linkedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}
