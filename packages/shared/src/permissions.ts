// Permission catalog and system roles (API Design V1, "Permission keys").
//
// A key is resource.action:scope.
// - any: every record in the academy.
// - own: only records of groups the user teaches (for sessions also the sessions the user taught,
//   see ADR-0006), or the user's own payments, or the user's own account. The guard
//   checks the key; the service then checks ownership and answers 403 FORBIDDEN otherwise.

export const PERMISSIONS = {
  'instructors.read:any': 'View instructor accounts',
  'instructors.manage:any': 'Create, edit and deactivate instructor accounts',
  'students.read:any': 'View every student',
  'students.read:own': 'View students in groups the user teaches',
  'students.manage:any': 'Create and edit student records',
  'groups.read:any': 'View every group',
  'groups.read:own': 'View groups the user teaches',
  'groups.create:any': 'Create groups',
  'groups.update:any': 'Edit any group and its schedule',
  'groups.update:own': 'Edit groups the user teaches and their schedule',
  'enrollments.manage:any': 'Enroll and transfer students',
  'sessions.read:any': 'View every session',
  'sessions.read:own': 'View sessions of groups the user teaches',
  'sessions.update:any': 'Mark any session held, cancel, reschedule or add a make-up',
  'sessions.update:own':
    'Mark held, cancel, reschedule or add a make-up in groups the user teaches',
  'sessions.undo_held:any': 'Undo a session marked held by mistake',
  'attendance.read:any': 'View attendance and ratings of every session',
  'attendance.read:own': 'View attendance and ratings in groups the user teaches',
  'attendance.record:any': 'Record attendance and ratings for any session',
  'attendance.record:own': 'Record attendance and ratings in groups the user teaches',
  'payments.read:any': 'View every payment cycle and payment',
  'payments.read:own': "View the user's own payment cycles and payments",
  'payments.manage:any': 'Set plans and starting points, and record payments',
  'reminders.manage:any': 'Configure reminder rules',
  'announcements.send:any': 'Send announcements',
  'materials.read:any': 'View material links',
  'materials.manage:any': 'Add, edit and order material links',
  'dashboard.read:any': 'View the admin dashboard',
  'audit.read:any': 'View the audit log',
  'reports.read:any': 'View reports',
  'evaluations.write:own': 'Write the evaluations asked of you',
  'evaluations.read:any': 'View student evaluations',
  'evaluations.manage:any': 'Request and cancel evaluations, and set the rule',
  'account.change_password:own': 'Change your own password',
  'session_evaluations.read:any': 'View every session evaluation',
  'session_evaluations.read:own': 'View the delivered evaluations of your own sessions',
  'session_evaluations.manage:any': 'Link session evaluations to sessions',
  'integrations.manage:any': 'Create and revoke integration keys',
} as const;

export type PermissionKey = keyof typeof PERMISSIONS;

/** any: every record in the academy. own: only the user's own records (see the top of the file). */
export type PermissionScope = 'any' | 'own';

/**
 * A permission without its scope, e.g. 'groups.read': what a route requires (@RequirePermission,
 * x-permission in openapi.yaml). The caller holds it when they have either scope of it.
 */
export type PermissionAction = PermissionKey extends `${infer Action}:${PermissionScope}`
  ? Action
  : never;

export const PERMISSION_KEYS = Object.keys(PERMISSIONS) as PermissionKey[];

/** Roles seeded in every academy; they cannot be deleted (roles.is_system). */
export const SystemRole = {
  Admin: 'Admin',
  Instructor: 'Instructor',
} as const;
export type SystemRole = (typeof SystemRole)[keyof typeof SystemRole];

export const SYSTEM_ROLE_PERMISSIONS: Record<SystemRole, readonly PermissionKey[]> = {
  // The admin holds every permission with scope any, and changes their own password. Only the
  // admin does: an instructor's password is set by the admin (ADR-0018).
  Admin: [...PERMISSION_KEYS.filter((key) => key.endsWith(':any')), 'account.change_password:own'],
  Instructor: [
    'students.read:own',
    'groups.read:own',
    'groups.update:own',
    'sessions.read:own',
    'sessions.update:own',
    'attendance.read:own',
    'attendance.record:own',
    'payments.read:own',
    'materials.read:any',
    'evaluations.write:own',
    // Unused until SCRUM-91: the delivered copies of their own sessions.
    'session_evaluations.read:own',
  ],
};
