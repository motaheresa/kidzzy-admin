import { useApiMutation, useQueryClient } from '@/lib/query';
import { updateSessionMeetLink } from '../api/sessions.api';
import { applySessionChange } from './applySessionChange';

/** Sets or corrects the Meet link of a Held session (SCRUM-90). The dialog shows the error. */
export function useUpdateSessionMeetLink(id: string) {
  const queryClient = useQueryClient();
  return useApiMutation({
    mutationFn: (meetLink: string) => updateSessionMeetLink(id, meetLink),
    meta: { errorHandling: 'local' },
    onSuccess: (session) => applySessionChange(queryClient, session),
  });
}
