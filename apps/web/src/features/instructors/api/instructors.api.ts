import { http } from '@/lib/http';
import type {
  Instructor,
  InstructorCreate,
  InstructorDetail,
  InstructorListParams,
  InstructorStatusAction,
  InstructorUpdate,
  Page,
} from '../types';

// The instructor endpoints (openapi.yaml, tag Instructors), as plain functions over the http
// client. Components never call them; the hooks in ../hooks do.

export const INSTRUCTORS_PAGE_SIZE = 20;

const path = (id: string) => `/instructors/${encodeURIComponent(id)}`;

/** GET /instructors: one page, with the search and the status filter when set. */
export function listInstructors(
  params: InstructorListParams,
  signal?: AbortSignal,
): Promise<Page<Instructor>> {
  const query = new URLSearchParams({
    page: String(params.page),
    pageSize: String(INSTRUCTORS_PAGE_SIZE),
  });
  if (params.search) query.set('search', params.search);
  if (params.status) query.set('status', params.status);
  return http.get<Page<Instructor>>(`/instructors?${query.toString()}`, { signal });
}

/**
 * GET /instructors?status=active: every active instructor (up to 100), for a choice list. A
 * waiting or deactivated instructor cannot be given a group (SCRUM-89).
 */
export function listActiveInstructors(signal?: AbortSignal): Promise<Page<Instructor>> {
  return http.get<Page<Instructor>>('/instructors?status=active&pageSize=100', { signal });
}

/** GET /instructors/{id}: the instructor with their groups. */
export function getInstructor(id: string, signal?: AbortSignal): Promise<InstructorDetail> {
  return http.get<InstructorDetail>(path(id), { signal });
}

/** POST /instructors: a new account with the password the admin chose (ADR-0018). */
export function createInstructor(input: InstructorCreate): Promise<Instructor> {
  return http.post<Instructor>('/instructors', input);
}

/** PATCH /instructors/{id}: only the fields sent change; null removes email or phone. */
export function updateInstructor(id: string, input: InstructorUpdate): Promise<Instructor> {
  return http.patch<Instructor>(path(id), input);
}

/** POST /instructors/{id}/reset-password: the instructor's new password, set by the admin. */
export function resetInstructorPassword(id: string, password: string): Promise<void> {
  return http.post<void>(`${path(id)}/reset-password`, { password });
}

/** POST /instructors/{id}/waitlist, /reactivate or /deactivate (SCRUM-89). */
export function changeInstructorStatus(
  id: string,
  action: InstructorStatusAction,
): Promise<Instructor> {
  return http.post<Instructor>(`${path(id)}/${action}`);
}
