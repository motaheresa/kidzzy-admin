import { PrinterIcon, UserXIcon } from 'lucide-react';
import { Link } from 'react-router';
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DetailList,
  EmptyState,
  Markdown,
  PageHeader,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui';
import { usePermissions, useSession } from '@/features/auth';
import { formatDateTime, formatNumber } from '@/lib/format';
import { useSessionEvaluation } from '../hooks/useSessionEvaluations';
import { ScoreBadges } from './BandBadge';
import { LinkSessionDialog } from './LinkSessionDialog';

/**
 * One session evaluation for the admin (SCRUM-90): the admin report and the copy for the
 * instructor (markdown, through the shared Markdown component), the criteria, the session it is
 * linked to, a way to link or relink it, and a print view (the app frame is hidden when printing,
 * so "print or PDF" gives just the evaluation).
 */
export function SessionEvaluationDetail({ id }: { id: string }) {
  const me = useSession();
  const timeZone = me.data?.academy.timezone ?? 'Africa/Cairo';
  const { can } = usePermissions();
  const evaluation = useSessionEvaluation(id);

  if (evaluation.isPending) return <Skeleton className="h-64 w-full" aria-label="جاري التحميل" />;
  if (evaluation.isError) {
    return evaluation.error.kind === 'notFound' ? (
      <EmptyState
        icon={<UserXIcon aria-hidden="true" />}
        title="التقييم ده مش موجود"
        action={
          <Button asChild variant="outline">
            <Link to="/session-evaluations">ارجع للتقييمات</Link>
          </Button>
        }
      />
    ) : (
      <Alert variant="danger">{evaluation.error.message}</Alert>
    );
  }

  const data = evaluation.data;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={`تقييم ${data.session?.group.name ?? 'حصة مش متربطة'}`}
        description={<ScoreBadges score={data.score} band={data.band} />}
        actions={
          <div className="flex flex-wrap gap-2" data-print="hide">
            {can('session_evaluations.manage') && <LinkSessionDialog evaluation={data} />}
            <Button variant="outline" onClick={() => window.print()}>
              <PrinterIcon aria-hidden="true" />
              طباعة او PDF
            </Button>
          </div>
        }
      />

      <Card>
        <CardContent>
          <DetailList
            items={[
              { label: 'التسجيل', value: formatDateTime(data.recordedAt, timeZone) },
              {
                label: 'الحصة',
                value: data.session ? (
                  <Link
                    to={`/sessions/${data.session.id}`}
                    className="text-primary underline-offset-4 hover:underline"
                  >
                    {data.session.group.name}
                    {data.session.sessionNumber === null
                      ? ''
                      : ` · حصة ${formatNumber(data.session.sessionNumber)}`}
                    {` · ${formatDateTime(data.session.scheduledAt, timeZone)}`}
                  </Link>
                ) : (
                  'مش متربط'
                ),
              },
              { label: 'المدرس', value: data.instructor?.name ?? 'مش متربط' },
              { label: 'كود الميت', value: <span dir="ltr">{data.meetCode}</span> },
              {
                label: 'التسجيل على درايف',
                value: data.recordingUrl ? (
                  <a
                    href={data.recordingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary underline underline-offset-4"
                  >
                    افتح التسجيل
                  </a>
                ) : null,
              },
            ]}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>المعايير</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>المعيار</TableHead>
                <TableHead>الوزن</TableHead>
                <TableHead>الدرجة</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.criteria.map((criterion) => (
                <TableRow key={criterion.name}>
                  <TableCell>{criterion.name}</TableCell>
                  <TableCell className="numeric">{formatNumber(criterion.weight)}%</TableCell>
                  <TableCell className="numeric">{formatNumber(criterion.score)}/10</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>تقرير الأدمن</CardTitle>
        </CardHeader>
        <CardContent>
          <Markdown>{data.adminReport}</Markdown>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>نسخة المدرس</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground" data-print="hide">
            لسه ما اتبعتتش للمدرس.
          </p>
          <Markdown>{data.instructorReport}</Markdown>
        </CardContent>
      </Card>
    </div>
  );
}
