import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { useApiMutation, useQueryClient, type QueryClient } from '@/lib/query';
import {
  createInstructor,
  changeInstructorStatus,
  resetInstructorPassword,
  updateInstructor,
} from '../api/instructors.api';
import { instructorKeys } from '../api/instructors.keys';
import type {
  Instructor,
  InstructorCreate,
  InstructorDetail,
  InstructorStatus,
  InstructorStatusAction,
  InstructorUpdate,
} from '../types';

/** After a change: every list page is stale, and the detail takes the new values at once. */
function applyChange(queryClient: QueryClient, instructor: Instructor) {
  queryClient.setQueryData<InstructorDetail>(instructorKeys.detail(instructor.id), (detail) =>
    detail ? { ...detail, ...instructor } : detail,
  );
  return queryClient.invalidateQueries({ queryKey: instructorKeys.lists() });
}

/** Creating an account. The form shows the errors; on success the new instructor opens. */
export function useCreateInstructor() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return useApiMutation<Instructor, InstructorCreate>({
    mutationFn: createInstructor,
    meta: { errorHandling: 'local' },
    onSuccess: async (instructor) => {
      await applyChange(queryClient, instructor);
      toast.success('اتضاف المدرس');
      await navigate(`/instructors/${instructor.id}`, { replace: true });
    },
  });
}

/** Editing name, email or phone. The form shows the errors; on success the detail opens. */
export function useUpdateInstructor(id: string) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return useApiMutation<Instructor, InstructorUpdate>({
    mutationFn: (input) => updateInstructor(id, input),
    meta: { errorHandling: 'local' },
    onSuccess: async (instructor) => {
      await applyChange(queryClient, instructor);
      toast.success('اتحفظت البيانات');
      await navigate(`/instructors/${id}`, { replace: true });
    },
  });
}

/**
 * Setting the instructor's password (US-02, ADR-0018). Nothing to update in the cache: their data
 * does not change. The dialog shows the errors itself.
 */
export function useResetInstructorPassword(id: string) {
  return useApiMutation<void, string>({
    mutationFn: (password) => resetInstructorPassword(id, password),
    meta: { errorHandling: 'local' },
  });
}

const STATUS_TOASTS: Record<InstructorStatus, string> = {
  active: 'المدرس بقى شغال',
  waiting: 'المدرس اتحط في قايمة الانتظار',
  inactive: 'الحساب اتقفل',
};

/**
 * Moving an instructor to another status (SCRUM-89). With `showErrorsHere` the caller shows the
 * error itself (the dialog, for the 409 INSTRUCTOR_HAS_GROUPS); otherwise the global reporter
 * toasts it.
 */
export function useChangeInstructorStatus(id: string, { showErrorsHere = false } = {}) {
  const queryClient = useQueryClient();
  return useApiMutation<Instructor, InstructorStatusAction>({
    mutationFn: (action) => changeInstructorStatus(id, action),
    meta: showErrorsHere ? { errorHandling: 'local' } : undefined,
    onSuccess: async (instructor) => {
      await applyChange(queryClient, instructor);
      toast.success(STATUS_TOASTS[instructor.status]);
    },
  });
}
