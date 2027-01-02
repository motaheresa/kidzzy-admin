import type {
  Instructor,
  InstructorCreate,
  InstructorDetail,
  InstructorStatus,
  InstructorUpdate,
  Page,
} from '@kidzzy/shared';

/** The API's instructor shapes (openapi.yaml, tag Instructors). */
export type {
  Instructor,
  InstructorCreate,
  InstructorDetail,
  InstructorStatus,
  InstructorUpdate,
  Page,
};

/** One page of the instructors list, as kept in the URL. */
export interface InstructorListParams {
  page: number;
  search: string;
  /** undefined: every status (SCRUM-89). */
  status: InstructorStatus | undefined;
}

/** The action endpoints that move an instructor between the statuses (SCRUM-89). */
export type InstructorStatusAction = 'waitlist' | 'reactivate' | 'deactivate';
