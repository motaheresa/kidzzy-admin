import { PlusIcon, UsersIcon } from 'lucide-react';
import { Link } from 'react-router';
import {
  Alert,
  Button,
  EmptyState,
  Pagination,
  SearchInput,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  ToggleGroup,
  ToggleGroupItem,
} from '@/components/ui';
import { usePermissions } from '@/features/auth';
import { useListParams } from '@/lib/hooks';
import { INSTRUCTORS_PAGE_SIZE } from '../api/instructors.api';
import { useInstructors } from '../hooks/useInstructors';
import type { InstructorStatus } from '../types';
import { InstructorStatusBadge } from './InstructorStatusBadge';

const STATUS_FILTERS = [
  { value: 'all', label: 'الكل' },
  { value: 'active', label: 'شغالين' },
  { value: 'waiting', label: 'في الانتظار' },
  { value: 'inactive', label: 'متوقفين' },
] as const;

/** The status in the URL, or undefined for any other value (an old or hand-typed link). */
function readStatus(value: string | null): InstructorStatus | undefined {
  return value === 'active' || value === 'waiting' || value === 'inactive' ? value : undefined;
}

/**
 * The instructors list (US-04): search by name, email or phone, the status filter (SCRUM-89) and
 * the page, all kept in the URL; a table with a link to each instructor; empty and error states.
 */
export function InstructorsList() {
  const { page, search, setPage, setSearch, param, setParam } = useListParams();
  const status = readStatus(param('status'));
  const instructors = useInstructors({ page, search, status });
  const { can } = usePermissions();
  const canManage = can('instructors.manage');
  const filtered = Boolean(search) || status !== undefined;
  const filter = status ?? 'all';

  const addButton = canManage && (
    <Button asChild>
      <Link to="/instructors/new">
        <PlusIcon aria-hidden="true" />
        اضافة مدرس
      </Link>
    </Button>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <SearchInput
          label="دور على مدرس"
          placeholder="الاسم او الايميل او الموبايل"
          defaultValue={search}
          onSearch={setSearch}
        />
        <ToggleGroup
          type="single"
          // Radix lays a toggle group out left to right unless it is told otherwise.
          dir="rtl"
          aria-label="الحالة"
          value={filter}
          onValueChange={(value) => {
            // Radix sends "" when the selected item is clicked again; keep a filter selected.
            if (!value) return;
            setParam('status', value === 'all' ? null : value);
          }}
        >
          {STATUS_FILTERS.map((f) => (
            <ToggleGroupItem key={f.value} value={f.value}>
              {f.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <div className="ms-auto">{addButton}</div>
      </div>

      {instructors.isPending ? (
        <div className="grid gap-2" aria-label="جاري التحميل">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : instructors.isError ? (
        <Alert variant="danger">
          {instructors.error.message}{' '}
          <Button variant="link" className="h-auto p-0" onClick={() => void instructors.refetch()}>
            جرب تاني
          </Button>
        </Alert>
      ) : instructors.data.data.length === 0 ? (
        <EmptyState
          icon={<UsersIcon aria-hidden="true" />}
          title={filtered ? 'مفيش مدرس بالبحث ده' : 'مفيش مدرسين لسه'}
          description={filtered ? 'جرب كلمة تانية او شيل الفلتر.' : 'ابدأ باضافة اول مدرس.'}
          action={filtered ? undefined : addButton || undefined}
        />
      ) : (
        <>
          <Table aria-busy={instructors.isPlaceholderData || undefined}>
            <TableHeader>
              <TableRow>
                <TableHead>الاسم</TableHead>
                <TableHead>الايميل</TableHead>
                <TableHead>الموبايل</TableHead>
                <TableHead>الحالة</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {instructors.data.data.map((instructor) => (
                <TableRow key={instructor.id}>
                  <TableCell className="font-medium">
                    <Link
                      to={`/instructors/${instructor.id}`}
                      className="text-primary underline-offset-4 hover:underline"
                    >
                      {instructor.name}
                    </Link>
                  </TableCell>
                  <TableCell dir="ltr" className="text-end">
                    {instructor.email ?? '—'}
                  </TableCell>
                  <TableCell dir="ltr" className="text-end">
                    {instructor.phone ?? '—'}
                  </TableCell>
                  <TableCell>
                    <InstructorStatusBadge status={instructor.status} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Pagination
            page={page}
            pageSize={INSTRUCTORS_PAGE_SIZE}
            total={instructors.data.meta.total}
            onPageChange={setPage}
          />
        </>
      )}
    </div>
  );
}
