import { useParams } from 'react-router';
import { SessionEvaluationDetail } from '@/features/session-evaluations';

/** /session-evaluations/:id: one evaluation, for the admin (SCRUM-90). Composition only. */
export function SessionEvaluationPage() {
  const { id = '' } = useParams();
  return <SessionEvaluationDetail id={id} />;
}
