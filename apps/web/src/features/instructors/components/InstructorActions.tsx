import { useState } from 'react';
import { Alert, Button, ConfirmDialog } from '@/components/ui';
import { useChangeInstructorStatus } from '../hooks/useInstructorMutations';
import type { Instructor, InstructorStatusAction } from '../types';

/**
 * Moving an instructor between the statuses (SCRUM-89), by what they are now:
 * - active: put on the waiting list, or close the account;
 * - waiting: activate, or close the account;
 * - inactive: activate, or put on the waiting list.
 * Waiting and closing ask first (ConfirmDialog); activating only gives access, so it does not.
 * Nothing is ever deleted.
 */
export function InstructorActions({ instructor }: { instructor: Instructor }) {
  const { status } = instructor;
  return (
    <>
      {status !== 'active' && <ActivateButton instructor={instructor} />}
      {status !== 'waiting' && (
        <StatusDialog
          instructor={instructor}
          action="waitlist"
          trigger="حطه في الانتظار"
          title={`تحط ${instructor.name} في قايمة الانتظار؟`}
          description="هيقدر يسجل دخول بس مش هيشوف غير رسالة الانتظار، ومش هياخد جروبات ولا اعلانات. هيخرج من كل الاجهزة خلال ربع ساعة."
          confirmLabel="ايوه، حطه في الانتظار"
          tone="primary"
        />
      )}
      {status !== 'inactive' && (
        <StatusDialog
          instructor={instructor}
          action="deactivate"
          trigger="اقفل الحساب"
          title={`تقفل حساب ${instructor.name}؟`}
          description="مش هيقدر يسجل دخول، وهيخرج من كل الاجهزة خلال ربع ساعة. بياناته وتاريخه هيفضلوا زي ما هم."
          confirmLabel="ايوه، اقفله"
          tone="danger"
        />
      )}
    </>
  );
}

function ActivateButton({ instructor }: { instructor: Instructor }) {
  const change = useChangeInstructorStatus(instructor.id);
  return (
    <Button
      variant="secondary"
      loading={change.isPending}
      onClick={() => change.mutate('reactivate')}
    >
      فعله
    </Button>
  );
}

/** A status change that asks first; its error (the 409 of a waitlist) shows in the dialog. */
function StatusDialog({
  instructor,
  action,
  trigger,
  title,
  description,
  confirmLabel,
  tone,
}: {
  instructor: Instructor;
  action: Exclude<InstructorStatusAction, 'reactivate'>;
  trigger: string;
  title: string;
  description: string;
  confirmLabel: string;
  tone: 'primary' | 'danger';
}) {
  const [open, setOpen] = useState(false);
  const change = useChangeInstructorStatus(instructor.id, { showErrorsHere: true });
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) change.reset();
      }}
      trigger={<Button variant="outline">{trigger}</Button>}
      title={title}
      description={description}
      confirmLabel={confirmLabel}
      tone={tone}
      busy={change.isPending}
      onConfirm={() => change.mutate(action, { onSuccess: () => setOpen(false) })}
    >
      {change.isError && <Alert variant="danger">{change.error.message}</Alert>}
    </ConfirmDialog>
  );
}
