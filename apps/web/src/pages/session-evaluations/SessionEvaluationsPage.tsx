import { PageHeader } from '@/components/ui';
import { SessionEvaluationsList } from '@/features/session-evaluations';

/** /session-evaluations: the evaluations of the nightly task, for the admin (SCRUM-90). */
export function SessionEvaluationsPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="تقييمات السيشنز"
        description="تقييم كل حصة متسجلة، بيوصل كل ليلة ويتربط بالحصة بكود الميت."
      />
      <SessionEvaluationsList />
    </div>
  );
}
