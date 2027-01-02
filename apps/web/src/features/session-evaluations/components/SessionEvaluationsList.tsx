import { ClipboardListIcon } from 'lucide-react';
import { Link } from 'react-router';
import {
  Alert,
  EmptyState,
  FormField,
  Label,
  Pagination,
  Select,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui';
import { useSession } from '@/features/auth';
import { useGroupOptions } from '@/features/groups';
import { useInstructorOptions } from '@/features/instructors';
import { formatDateTime } from '@/lib/format';
import { useListParams } from '@/lib/hooks';
import { SESSION_EVALUATIONS_PAGE_SIZE } from '../api/session-evaluations.api';
import { useSessionEvaluations } from '../hooks/useSessionEvaluations';
import { BAND_VALUES, BANDS } from '../lib/bands';
import { ScoreBadges } from './BandBadge';

const LINKED = { linked: true, unlinked: false } as const;

/**
 * The admin's session evaluations (SCRUM-90), newest recording first. The filters (instructor,
 * group, a period of academy-local days, band, linked or not) and the page live in the URL, so a
 * reload or a shared link keeps them.
 */
export function SessionEvaluationsList() {
  const me = useSession();
  const timeZone = me.data?.academy.timezone ?? 'Africa/Cairo';
  const { page, from, to, setPage, setRange, param, setParam } = useListParams();
  const groups = useGroupOptions();
  const instructors = useInstructorOptions();

  const band = BAND_VALUES.find((value) => value === param('band'));
  const linkedParam = param('linked');
  const linked =
    linkedParam === 'linked' || linkedParam === 'unlinked' ? LINKED[linkedParam] : undefined;
  const backwards = Boolean(from && to && from > to);
  const evaluations = useSessionEvaluations(
    {
      page,
      instructorId: param('instructorId') ?? undefined,
      groupId: param('groupId') ?? undefined,
      from,
      to,
      band,
      linked,
    },
    !backwards,
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="evaluations-instructor">المدرس</Label>
          <Select
            id="evaluations-instructor"
            value={param('instructorId') ?? ''}
            onChange={(event) => setParam('instructorId', event.target.value)}
          >
            <option value="">الكل</option>
            {instructors.data?.data.map((instructor) => (
              <option key={instructor.id} value={instructor.id}>
                {instructor.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="evaluations-group">الجروب</Label>
          <Select
            id="evaluations-group"
            value={param('groupId') ?? ''}
            onChange={(event) => setParam('groupId', event.target.value)}
          >
            <option value="">الكل</option>
            {groups.data?.data.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="evaluations-band">التقدير</Label>
          <Select
            id="evaluations-band"
            value={band ?? ''}
            onChange={(event) => setParam('band', event.target.value)}
          >
            <option value="">الكل</option>
            {BAND_VALUES.map((value) => (
              <option key={value} value={value}>
                {BANDS[value].label}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="evaluations-linked">الربط</Label>
          <Select
            id="evaluations-linked"
            value={linkedParam === 'linked' || linkedParam === 'unlinked' ? linkedParam : ''}
            onChange={(event) => setParam('linked', event.target.value)}
          >
            <option value="">الكل</option>
            <option value="linked">متربط بحصة</option>
            <option value="unlinked">مش متربط</option>
          </Select>
        </div>
        <FormField
          label="من"
          type="date"
          value={from ?? ''}
          onChange={(event) => setRange(event.target.value || undefined, to)}
        />
        <FormField
          label="لحد"
          type="date"
          value={to ?? ''}
          onChange={(event) => setRange(from, event.target.value || undefined)}
          error={backwards ? 'آخر يوم لازم يكون بعد أول يوم' : undefined}
        />
      </div>

      {backwards ? null : evaluations.isPending ? (
        <Skeleton className="h-40 w-full" aria-label="جاري التحميل" />
      ) : evaluations.isError ? (
        <Alert variant="danger">{evaluations.error.message}</Alert>
      ) : evaluations.data.data.length === 0 ? (
        <EmptyState
          icon={<ClipboardListIcon aria-hidden="true" />}
          title="مفيش تقييمات"
          description="التقييمات بتيجي كل ليلة من المهمة المجدولة. جرب فلتر تاني."
        />
      ) : (
        <>
          <Table aria-busy={evaluations.isPlaceholderData || undefined}>
            <TableHeader>
              <TableRow>
                <TableHead>التسجيل</TableHead>
                <TableHead>التقييم</TableHead>
                <TableHead>الجروب</TableHead>
                <TableHead>المدرس</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {evaluations.data.data.map((evaluation) => (
                <TableRow key={evaluation.id}>
                  <TableCell className="numeric whitespace-nowrap">
                    <Link
                      to={`/session-evaluations/${evaluation.id}`}
                      className="text-primary underline-offset-4 hover:underline"
                    >
                      {formatDateTime(evaluation.recordedAt, timeZone)}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <ScoreBadges score={evaluation.score} band={evaluation.band} />
                  </TableCell>
                  <TableCell>{evaluation.session?.group.name ?? '—'}</TableCell>
                  <TableCell>{evaluation.instructor?.name ?? 'مش متربط'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Pagination
            page={page}
            pageSize={SESSION_EVALUATIONS_PAGE_SIZE}
            total={evaluations.data.meta.total}
            onPageChange={setPage}
          />
        </>
      )}
    </div>
  );
}
