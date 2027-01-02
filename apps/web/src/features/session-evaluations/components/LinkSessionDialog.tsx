import { useState } from 'react';
import { Alert, Button, ConfirmDialog, SelectField } from '@/components/ui';
import { useSession } from '@/features/auth';
import { useGroupOptions } from '@/features/groups';
import { formatDateTime, formatNumber } from '@/lib/format';
import { useHeldSessions, useLinkSessionEvaluation } from '../hooks/useSessionEvaluations';
import type { SessionEvaluation } from '../types';

/**
 * Links (or relinks) an evaluation to a Held session by hand (SCRUM-90): pick a group, then one of
 * its Held sessions. A link made here is kept whatever is marked Held later.
 */
export function LinkSessionDialog({ evaluation }: { evaluation: SessionEvaluation }) {
  const [open, setOpen] = useState(false);
  const [groupId, setGroupId] = useState('');
  const [sessionId, setSessionId] = useState('');
  const me = useSession();
  const timeZone = me.data?.academy.timezone ?? 'Africa/Cairo';
  const groups = useGroupOptions();
  const sessions = useHeldSessions(groupId);
  const link = useLinkSessionEvaluation(evaluation.id);

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setGroupId(evaluation.session?.group.id ?? '');
          setSessionId(evaluation.session?.id ?? '');
        } else link.reset();
      }}
      trigger={
        <Button variant="outline">{evaluation.session ? 'غيّر الحصة' : 'اربطه بحصة'}</Button>
      }
      title="تربط التقييم بأنهي حصة؟"
      description="اختار الجروب وبعدين الحصة اللي اتعملت. الربط ده مش بيتغير لوحده بعدين."
      confirmLabel="اربط"
      busy={link.isPending}
      onConfirm={() => {
        if (sessionId) link.mutate(sessionId, { onSuccess: () => setOpen(false) });
      }}
    >
      <div className="flex flex-col gap-4">
        <SelectField
          label="الجروب"
          value={groupId}
          onChange={(event) => {
            setGroupId(event.target.value);
            setSessionId('');
          }}
        >
          <option value="">اختار جروب</option>
          {groups.data?.data.map((group) => (
            <option key={group.id} value={group.id}>
              {group.name}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="الحصة"
          value={sessionId}
          disabled={!groupId || sessions.isPending}
          onChange={(event) => setSessionId(event.target.value)}
        >
          <option value="">اختار حصة</option>
          {sessions.data?.map((session) => (
            <option key={session.id} value={session.id}>
              {session.sessionNumber === null
                ? ''
                : `حصة ${formatNumber(session.sessionNumber)} · `}
              {formatDateTime(session.scheduledAt, timeZone)}
            </option>
          ))}
        </SelectField>
        {groupId && sessions.isSuccess && sessions.data.length === 0 && (
          <p className="text-sm text-muted-foreground">مفيش حصص اتعملت في الجروب ده.</p>
        )}
        {link.isError && <Alert variant="danger">{link.error.message}</Alert>}
      </div>
    </ConfirmDialog>
  );
}
