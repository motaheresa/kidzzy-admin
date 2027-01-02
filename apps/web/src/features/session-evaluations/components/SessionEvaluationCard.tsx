import { Link } from 'react-router';
import { Card, CardContent, CardHeader, CardTitle, Skeleton } from '@/components/ui';
import { usePermissions, useSession } from '@/features/auth';
import { formatDateTime } from '@/lib/format';
import { useSessionEvaluations } from '../hooks/useSessionEvaluations';
import { ScoreBadges } from './BandBadge';

/**
 * The evaluations of one session, on its page (SCRUM-90), for the admin only: an instructor sees
 * no card (their copies come with SCRUM-91). Nothing shows when the session has none.
 */
export function SessionEvaluationCard({ sessionId }: { sessionId: string }) {
  const { scopeFor } = usePermissions();
  const admin = scopeFor('session_evaluations.read') === 'any';
  const me = useSession();
  const timeZone = me.data?.academy.timezone ?? 'Africa/Cairo';
  const evaluations = useSessionEvaluations({ page: 1, sessionId }, admin);

  if (!admin || evaluations.isError) return null;
  if (evaluations.isPending) return <Skeleton className="h-20 w-full" aria-label="جاري التحميل" />;
  if (evaluations.data.data.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>تقييم الحصة</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col gap-3">
          {evaluations.data.data.map((evaluation) => (
            <li key={evaluation.id} className="flex flex-wrap items-center gap-3">
              <ScoreBadges score={evaluation.score} band={evaluation.band} />
              <Link
                to={`/session-evaluations/${evaluation.id}`}
                className="text-primary underline-offset-4 hover:underline"
              >
                افتح التقييم ({formatDateTime(evaluation.recordedAt, timeZone)})
              </Link>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
