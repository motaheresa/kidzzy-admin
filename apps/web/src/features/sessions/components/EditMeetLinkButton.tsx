import { useState } from 'react';
import type { Session } from '@kidzzy/shared';
import { Alert, Button, ConfirmDialog, FormField } from '@/components/ui';
import { usePermissions, useSession } from '@/features/auth';
import { useUpdateSessionMeetLink } from '../hooks/useUpdateSessionMeetLink';
import { canWriteSession } from './session-access';

const LINK_REQUIRED = 'حط لينك الميت';

/**
 * Sets or corrects the Google Meet link of a Held session (SCRUM-90), for whoever may mark it
 * Held: the instructor on the session, or the admin. The evaluations of that meeting link to the
 * session. The API decides again.
 */
export function EditMeetLinkButton({ session }: { session: Session }) {
  const [open, setOpen] = useState(false);
  const [meetLink, setMeetLink] = useState('');
  const [blank, setBlank] = useState(false);
  const me = useSession();
  const { can, scopeFor } = usePermissions();
  const update = useUpdateSessionMeetLink(session.id);
  if (
    session.status !== 'held' ||
    !canWriteSession(session, me.data?.id, can, scopeFor('sessions.update'))
  ) {
    return null;
  }

  const linkError = blank ? LINK_REQUIRED : update.error?.fieldErrors.meetLink;
  const otherError = update.isError && !update.error.fieldErrors.meetLink;

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next)
          setMeetLink(session.meetCode ? `https://meet.google.com/${session.meetCode}` : '');
        else {
          update.reset();
          setBlank(false);
        }
      }}
      trigger={
        <Button variant="link" className="h-auto min-h-11 px-0 text-sm">
          {session.meetCode ? 'عدّل' : 'ضيف'}
        </Button>
      }
      title="لينك الميت بتاع الحصة"
      confirmLabel="احفظ"
      busy={update.isPending}
      onConfirm={() => {
        if (!meetLink.trim()) {
          setBlank(true);
          return;
        }
        update.mutate(meetLink.trim(), { onSuccess: () => setOpen(false) });
      }}
    >
      <FormField
        label="لينك الميت"
        type="url"
        dir="ltr"
        className="text-start"
        placeholder="https://meet.google.com/abc-defg-hij"
        value={meetLink}
        onChange={(event) => {
          setMeetLink(event.target.value);
          setBlank(false);
        }}
        error={linkError}
        maxLength={200}
        required
      />
      {otherError && <Alert variant="danger">{update.error.message}</Alert>}
    </ConfirmDialog>
  );
}
