import { Badge } from '@/components/ui';
import type { InstructorStatus } from '../types';

const BADGES: Record<
  InstructorStatus,
  { label: string; variant: 'success' | 'warning' | 'neutral' }
> = {
  active: { label: 'شغال', variant: 'success' },
  waiting: { label: 'في الانتظار', variant: 'warning' },
  inactive: { label: 'متوقف', variant: 'neutral' },
};

/** Active, on the waiting list (SCRUM-89) or deactivated, as a badge. */
export function InstructorStatusBadge({ status }: { status: InstructorStatus }) {
  const { label, variant } = BADGES[status];
  return <Badge variant={variant}>{label}</Badge>;
}
