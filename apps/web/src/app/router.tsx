import { createBrowserRouter, type RouteObject } from 'react-router';
import { ChangePasswordPage } from '@/pages/ChangePasswordPage';
import { EvaluationPage } from '@/pages/EvaluationPage';
import { EvaluationSettingsPage } from '@/pages/settings/EvaluationSettingsPage';
import { IntegrationKeysPage } from '@/pages/settings/IntegrationKeysPage';
import { SessionEvaluationPage } from '@/pages/session-evaluations/SessionEvaluationPage';
import { SessionEvaluationsPage } from '@/pages/session-evaluations/SessionEvaluationsPage';
import { EditGroupPage } from '@/pages/groups/EditGroupPage';
import { EnrollStudentPage } from '@/pages/groups/EnrollStudentPage';
import { GroupPage } from '@/pages/groups/GroupPage';
import { GroupsPage } from '@/pages/groups/GroupsPage';
import { NewGroupPage } from '@/pages/groups/NewGroupPage';
import { HomePage } from '@/pages/HomePage';
import { EditInstructorPage } from '@/pages/instructors/EditInstructorPage';
import { InstructorPage } from '@/pages/instructors/InstructorPage';
import { InstructorsPage } from '@/pages/instructors/InstructorsPage';
import { MaterialsPage } from '@/pages/materials/MaterialsPage';
import { NewInstructorPage } from '@/pages/instructors/NewInstructorPage';
import { SetInstructorPlanPage } from '@/pages/instructors/SetInstructorPlanPage';
import { AnnouncementsPage } from '@/pages/announcements/AnnouncementsPage';
import { AuditLogPage } from '@/pages/audit/AuditLogPage';
import { ReminderRulesPage } from '@/pages/reminder-rules/ReminderRulesPage';
import { ReportsFinancePage } from '@/pages/reports/ReportsFinancePage';
import { ReportsInstructorsPage } from '@/pages/reports/ReportsInstructorsPage';
import { ReportsOverviewPage } from '@/pages/reports/ReportsOverviewPage';
import { ReportsSessionsPage } from '@/pages/reports/ReportsSessionsPage';
import { ReportsStudentsPage } from '@/pages/reports/ReportsStudentsPage';
import { LoginPage } from '@/pages/LoginPage';
import { NotificationsPage } from '@/pages/notifications/NotificationsPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { PaymentsPage } from '@/pages/payments/PaymentsPage';
import { RouteErrorPage } from '@/pages/RouteErrorPage';
import { SessionPage } from '@/pages/sessions/SessionPage';
import { ChangeStudentPlanPage } from '@/pages/students/ChangeStudentPlanPage';
import { EditStudentPage } from '@/pages/students/EditStudentPage';
import { NewStudentPage } from '@/pages/students/NewStudentPage';
import { StudentPage } from '@/pages/students/StudentPage';
import { StudentsPage } from '@/pages/students/StudentsPage';
import { TransferStudentPage } from '@/pages/students/TransferStudentPage';
import { ProtectedLayout } from './layouts/ProtectedLayout';
import { PublicLayout } from './layouts/PublicLayout';
import { ReportsLayout } from './layouts/ReportsLayout';
import { RootLayout } from './layouts/RootLayout';
import { SessionGateLayout } from './layouts/SessionGate';
import { RequirePermission } from './RequirePermission';

/**
 * Every route of the app (ADR-0012). Layout routes have no path: they wrap their children.
 *   RootLayout (toaster, error boundary)
 *     PublicLayout     /login        signed-in users are sent home
 *     ProtectedLayout  /             signed-out users are sent to /login?returnTo=…
 *       RequirePermission account.change_password /change-password   the admin only (ADR-0018)
 *       /evaluation        any signed-in user; the only screen while an evaluation must be written
 *       RequirePermission sessions.read        /sessions/:id
 *       RequirePermission materials.read       /materials
 *       RequirePermission groups.read          /groups, /groups/:id
 *       RequirePermission groups.create        /groups/new
 *       RequirePermission groups.update        /groups/:id/edit
 *       RequirePermission enrollments.manage   /groups/:id/enroll, /students/:id/transfer
 *       RequirePermission students.read        /students, /students/:id
 *       RequirePermission students.manage      /students/new, /students/:id/edit
 *       RequirePermission payments.manage      /students/:id/plan, /instructors/:id/plan
 *       RequirePermission audit.read (any)     /audit-log
 *       RequirePermission announcements.send (any) /announcements
 *       RequirePermission reminders.manage (any) /reminder-rules
 *       RequirePermission evaluations.manage (any) /settings/evaluations
 *       RequirePermission session_evaluations.read (any) /session-evaluations, /session-evaluations/:id
 *       RequirePermission integrations.manage (any) /settings/integration-keys
 *       RequirePermission instructors.read     /instructors, /instructors/:id
 *       RequirePermission instructors.manage   /instructors/new, /instructors/:id/edit
 *     SessionGateLayout  (same sign-in rules, no app shell)
 *       RequirePermission reports.read (any)
 *         ReportsLayout  the reports workspace frame: /reports, /reports/finance, /reports/sessions, /reports/instructors, /reports/students
 *     NotFoundPage     *
 *     DesignSystemPage /dev/design-system   development only
 * A new signed-in screen is a child of ProtectedLayout, inside a RequirePermission for the
 * permission its main endpoint requires, and gets its link in layouts/AppNav.tsx.
 */

/**
 * Development-only routes. import.meta.env.DEV is the constant false in a production build, so
 * this array is empty there and the dynamic import, with the whole page, is dropped from the
 * bundle (scripts/check-build.mjs fails if it is not).
 */
const devRoutes: RouteObject[] = import.meta.env.DEV
  ? [
      {
        path: '/dev/design-system',
        lazy: async () => ({
          Component: (await import('@/pages/dev/DesignSystemPage')).DesignSystemPage,
        }),
      },
    ]
  : [];

export const routes: RouteObject[] = [
  {
    element: <RootLayout />,
    errorElement: <RouteErrorPage />,
    children: [
      { element: <PublicLayout />, children: [{ path: '/login', element: <LoginPage /> }] },
      {
        element: <ProtectedLayout />,
        children: [
          { path: '/', element: <HomePage /> },
          {
            element: <RequirePermission permission="sessions.read" />,
            children: [{ path: '/sessions/:id', element: <SessionPage /> }],
          },
          // Only the admin changes their own password; an instructor's is set by the admin (ADR-0018).
          {
            element: <RequirePermission permission="account.change_password" />,
            children: [{ path: '/change-password', element: <ChangePasswordPage /> }],
          },
          { path: '/evaluation', element: <EvaluationPage /> },
          // Every signed-in user has a notification center: no extra permission (TS-02).
          { path: '/notifications', element: <NotificationsPage /> },
          // The instructors read the material links and the admin manages them (US-32, US-33).
          {
            element: <RequirePermission permission="materials.read" />,
            children: [{ path: '/materials', element: <MaterialsPage /> }],
          },
          {
            element: <RequirePermission permission="groups.read" />,
            children: [
              { path: '/groups', element: <GroupsPage /> },
              { path: '/groups/:id', element: <GroupPage /> },
            ],
          },
          {
            element: <RequirePermission permission="groups.create" />,
            children: [{ path: '/groups/new', element: <NewGroupPage /> }],
          },
          {
            element: <RequirePermission permission="groups.update" />,
            children: [{ path: '/groups/:id/edit', element: <EditGroupPage /> }],
          },
          {
            element: <RequirePermission permission="payments.manage" />,
            children: [
              { path: '/students/:id/plan', element: <ChangeStudentPlanPage /> },
              { path: '/instructors/:id/plan', element: <SetInstructorPlanPage /> },
            ],
          },
          {
            element: <RequirePermission permission="enrollments.manage" />,
            children: [
              { path: '/groups/:id/enroll', element: <EnrollStudentPage /> },
              { path: '/students/:id/transfer', element: <TransferStudentPage /> },
            ],
          },
          {
            element: <RequirePermission permission="students.read" />,
            children: [
              { path: '/students', element: <StudentsPage /> },
              { path: '/students/:id', element: <StudentPage /> },
            ],
          },
          {
            element: <RequirePermission permission="students.manage" />,
            children: [
              { path: '/students/new', element: <NewStudentPage /> },
              { path: '/students/:id/edit', element: <EditStudentPage /> },
            ],
          },
          {
            element: <RequirePermission permission="instructors.read" />,
            children: [
              { path: '/instructors', element: <InstructorsPage /> },
              { path: '/instructors/:id', element: <InstructorPage /> },
            ],
          },
          {
            element: <RequirePermission permission="payments.read" scope="any" />,
            children: [{ path: '/payments', element: <PaymentsPage /> }],
          },
          {
            element: <RequirePermission permission="audit.read" scope="any" />,
            children: [{ path: '/audit-log', element: <AuditLogPage /> }],
          },
          {
            element: <RequirePermission permission="announcements.send" scope="any" />,
            children: [{ path: '/announcements', element: <AnnouncementsPage /> }],
          },
          {
            element: <RequirePermission permission="reminders.manage" scope="any" />,
            children: [{ path: '/reminder-rules', element: <ReminderRulesPage /> }],
          },
          {
            element: <RequirePermission permission="evaluations.manage" scope="any" />,
            children: [{ path: '/settings/evaluations', element: <EvaluationSettingsPage /> }],
          },
          // The nightly session evaluations and the keys the task sends them with (SCRUM-90).
          {
            element: <RequirePermission permission="session_evaluations.read" scope="any" />,
            children: [
              { path: '/session-evaluations', element: <SessionEvaluationsPage /> },
              { path: '/session-evaluations/:id', element: <SessionEvaluationPage /> },
            ],
          },
          {
            element: <RequirePermission permission="integrations.manage" scope="any" />,
            children: [{ path: '/settings/integration-keys', element: <IntegrationKeysPage /> }],
          },
          {
            element: <RequirePermission permission="instructors.manage" />,
            children: [
              { path: '/instructors/new', element: <NewInstructorPage /> },
              { path: '/instructors/:id/edit', element: <EditInstructorPage /> },
            ],
          },
        ],
      },
      // The reports workspace has its own frame instead of the app shell (US-38): the session is
      // checked first, then reports.read, then the frame is drawn, so a user without the
      // permission sees the forbidden page and not an empty workspace.
      {
        element: <SessionGateLayout />,
        children: [
          {
            element: <RequirePermission permission="reports.read" scope="any" />,
            children: [
              {
                element: <ReportsLayout />,
                children: [
                  { path: '/reports', element: <ReportsOverviewPage /> },
                  { path: '/reports/finance', element: <ReportsFinancePage /> },
                  { path: '/reports/sessions', element: <ReportsSessionsPage /> },
                  { path: '/reports/instructors', element: <ReportsInstructorsPage /> },
                  { path: '/reports/students', element: <ReportsStudentsPage /> },
                ],
              },
            ],
          },
        ],
      },
      ...devRoutes,
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

/** The browser router (real URL and history). Tests use createMemoryRouter(routes) instead. */
export function createAppRouter() {
  return createBrowserRouter(routes);
}
