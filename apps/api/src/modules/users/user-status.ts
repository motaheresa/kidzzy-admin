import { InstructorStatus } from '@kidzzy/shared';

/**
 * The one status an account shows (SCRUM-89), from the two columns that store it: inactive when
 * deactivated (is_active false, whatever the waiting flag says), else waiting when on the waiting
 * list, else active. Every mapper derives it here, so the rule lives in one place.
 */
export function userStatus(user: { isActive: boolean; onWaitingList: boolean }): InstructorStatus {
  if (!user.isActive) return InstructorStatus.Inactive;
  return user.onWaitingList ? InstructorStatus.Waiting : InstructorStatus.Active;
}
