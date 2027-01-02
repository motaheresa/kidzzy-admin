import type {
  FinanceReport,
  InstructorsReport,
  Me,
  OverviewReport,
  Payment,
  Session,
  SessionsReport,
  StudentsReport,
} from '@kidzzy/shared';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { localToday } from '@/lib/format';
import { AppProviders } from './providers';
import { routes } from './router';

// The reports workspace (US-38), through the real routes with the API mocked at fetch.

const admin: Me = {
  id: 'admin-1',
  name: 'Mohamed',
  email: 'admin@test.local',
  phone: null,
  roles: ['Admin'],
  permissions: [
    'reports.read:any',
    'payments.read:any',
    'students.read:any',
    'instructors.read:any',
    'sessions.read:any',
    'groups.read:any',
  ],
  pendingEvaluations: 0,
  status: 'active',
  academy: { id: 'a1', name: 'KidzzyCoders', timezone: 'Africa/Cairo' },
};
const instructorUser: Me = {
  ...admin,
  id: 'ana-id',
  roles: ['Instructor'],
  permissions: ['sessions.read:own', 'payments.read:own'],
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const problem = (status: number, code: string) =>
  json(status, { type: 'about:blank', title: 'Error', status, code });

const overview: OverviewReport = {
  roundIncome: '5400.00',
  roundOutflow: '3000.00',
  roundNet: '2400.00',
  averageRoundWeeks: 2.5,
};

const finance: FinanceReport = {
  period: { from: '2026-11-01', to: '2026-11-30' },
  actual: { in: '4500.00', out: '1500.00', net: '3000.00' },
  expected: {
    in: '2700.00',
    out: '3000.00',
    net: '-300.00',
    skippedStudents: 2,
    skippedInstructorPairs: 1,
  },
  outstanding: {
    students: { count: 3, total: '2700.00' },
    instructors: { count: 1, total: '1500.00' },
  },
};

const sessionsReport: SessionsReport = {
  period: { from: '2026-11-01', to: '2026-11-30' },
  granularity: 'day',
  kpis: {
    held: 12,
    cancelled: 3,
    unmarked: 2,
    upcoming: 9,
    attendanceRate: 87.5,
    averageActualDurationMin: 58,
  },
  buckets: [
    { key: '2026-11-01', held: 2, cancelled: 0, unmarked: 0, upcoming: 0 },
    { key: '2026-11-02', held: 0, cancelled: 1, unmarked: 0, upcoming: 0 },
    { key: '2026-11-03', held: 1, cancelled: 0, unmarked: 1, upcoming: 3 },
  ],
};

const instructorsReport: InstructorsReport = {
  period: { from: '2026-11-01', to: '2026-11-30' },
  kpis: {
    activeInstructors: 2,
    held: 12,
    actualMinutes: 905,
    paid: '3000.00',
    due: { count: 2, total: '2700.00' },
    expectedOutflow: '5000.00',
  },
  rows: [
    {
      instructorId: 'ana-id',
      name: 'Ana',
      status: 'active',
      activeGroups: 2,
      held: 8,
      cancelled: 1,
      actualMinutes: 600,
      heldWithoutActualTimes: 2,
      attendanceRate: 87.5,
      paid: '2000.00',
      due: { count: 1, total: '1500.00' },
      expected: '2700.00',
    },
    {
      instructorId: 'omar-id',
      name: 'Omar',
      status: 'active',
      activeGroups: 1,
      held: 4,
      cancelled: 0,
      actualMinutes: 305,
      heldWithoutActualTimes: 0,
      attendanceRate: null,
      paid: '500.00',
      due: { count: 1, total: '1200.00' },
      expected: '2300.00',
    },
    {
      instructorId: 'zed-id',
      name: 'Zed',
      status: 'inactive',
      activeGroups: 0,
      held: 0,
      cancelled: 2,
      actualMinutes: 0,
      heldWithoutActualTimes: 0,
      attendanceRate: null,
      paid: '500.00',
      due: { count: 0, total: '0.00' },
      expected: '0.00',
    },
  ],
};

const studentRow = (
  name: string,
  over: Partial<StudentsReport['rows'][number]> = {},
): StudentsReport['rows'][number] => ({
  studentId: `id-${name.toLowerCase()}`,
  name,
  isActive: true,
  currentGroup: { id: 'g1', name: 'Scratch A' },
  present: 4,
  absent: 0,
  attendanceRate: 100,
  absenceStreak: 0,
  lastPresentAt: '2026-11-10T15:00:00.000Z',
  averagePerformance: 4,
  averageHomework: 5,
  cycle: null,
  ...over,
});

const studentsReport: StudentsReport = {
  period: { from: '2026-11-01', to: '2026-11-30' },
  granularity: 'day',
  kpis: {
    activeStudents: 12,
    joined: 3,
    left: 2,
    present: 40,
    absent: 10,
    attendanceRate: 80,
    averagePerformance: 4.2,
    averageHomework: 3.8,
    repeatedAbsence: 2,
  },
  buckets: [
    { key: '2026-11-01', present: 5, absent: 1 },
    { key: '2026-11-02', present: 0, absent: 0 },
    { key: '2026-11-03', present: 4, absent: 2 },
  ],
  rows: [
    studentRow('Ana', {
      present: 5,
      absent: 3,
      attendanceRate: 62.5,
      absenceStreak: 4,
      lastPresentAt: '2026-10-20T15:00:00.000Z',
      averagePerformance: 4.5,
      averageHomework: null,
      cycle: { sessionsCounted: 2, sessionsPerCycle: 4, status: 'in_progress' },
    }),
    studentRow('Zed', {
      isActive: false,
      currentGroup: null,
      present: 0,
      absent: 3,
      attendanceRate: null,
      absenceStreak: 3,
      lastPresentAt: null,
      averagePerformance: null,
      averageHomework: null,
      cycle: { sessionsCounted: 4, sessionsPerCycle: 4, status: 'due' },
    }),
    studentRow('Omar', {
      currentGroup: { id: 'g2', name: 'Scratch B' },
      present: 3,
      absent: 1,
      attendanceRate: 75,
      absenceStreak: 1,
    }),
    studentRow('Dina'),
  ],
};

const reportSession = (id: string, over: Partial<Session> = {}): Session => ({
  id,
  group: { id: 'g1', name: 'Scratch A' },
  instructorId: 'ana-id',
  instructorName: 'Ana',
  scheduledAt: '2026-11-03T15:00:00.000Z',
  durationMin: 60,
  status: 'held',
  sessionNumber: 4,
  isMakeup: false,
  compensatesSessionId: null,
  cancelReason: null,
  topic: 'Loops',
  actualStartedAt: '2026-11-03T15:00:00.000Z',
  actualEndedAt: '2026-11-03T16:05:00.000Z',
  actualDurationMin: 65,
  meetCode: null,
  ...over,
});

const payment = (id: string, over: Partial<Payment> = {}): Payment => ({
  id,
  cycleId: `c-${id}`,
  payeeType: 'student',
  payeeId: `st-${id}`,
  payeeName: `Layla ${id}`,
  groupId: null,
  groupName: null,
  cycleNumber: 2,
  amount: '900.00',
  paidOn: '2026-11-10',
  method: 'cash',
  note: null,
  recordedBy: { id: 'admin-1', name: 'Mohamed' },
  createdAt: '2026-11-10T10:00:00.000Z',
  ...over,
});

let fetchMock: MockInstance<typeof fetch>;
let calls: URL[];
let financeResponse: (url: URL) => Response;
let sessionsReportResponse: (url: URL) => Response;
let instructorsReportResponse: (url: URL) => Response;
let studentsReportResponse: (url: URL) => Response;

function api(me: Me) {
  fetchMock.mockImplementation((input) => {
    const url = new URL(String(input), 'http://localhost');
    const path = url.pathname.replace('/api/v1', '');
    calls.push(url);
    if (path === '/auth/me') return Promise.resolve(json(200, me));
    if (path === '/reports/overview') return Promise.resolve(json(200, overview));
    if (path === '/reports/finance') return Promise.resolve(financeResponse(url));
    if (path === '/reports/sessions') return Promise.resolve(sessionsReportResponse(url));
    if (path === '/reports/instructors') return Promise.resolve(instructorsReportResponse(url));
    if (path === '/reports/students') return Promise.resolve(studentsReportResponse(url));
    if (path === '/sessions') {
      return Promise.resolve(
        json(200, {
          data: [
            reportSession('s1'),
            reportSession('s2', { status: 'cancelled', topic: null, actualDurationMin: null }),
          ],
          meta: {
            page: Number(url.searchParams.get('page')),
            pageSize: Number(url.searchParams.get('pageSize')),
            total: 2,
          },
        }),
      );
    }
    if (path === '/groups') {
      return Promise.resolve(
        json(200, {
          data: [{ id: 'g1', name: 'Scratch A' }],
          meta: { page: 1, pageSize: 100, total: 1 },
        }),
      );
    }
    if (path === '/instructors') {
      return Promise.resolve(
        json(200, {
          data: [{ id: 'ana-id', name: 'Ana' }],
          meta: { page: 1, pageSize: 100, total: 1 },
        }),
      );
    }
    if (path === '/payments') {
      const pageSize = Number(url.searchParams.get('pageSize'));
      return Promise.resolve(
        json(200, {
          data: [
            payment('1'),
            payment('2', {
              payeeType: 'instructor',
              payeeId: 'ins-2',
              payeeName: 'Ana',
              groupName: 'Scratch A',
              method: 'transfer',
              amount: '1500.00',
            }),
          ],
          meta: { page: Number(url.searchParams.get('page')), pageSize, total: 2 },
        }),
      );
    }
    return Promise.resolve(problem(404, 'NOT_FOUND'));
  });
}

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return router;
}

const callsTo = (path: string) =>
  calls.filter((url) => url.pathname.replace('/api/v1', '') === path);
const search = (router: ReturnType<typeof renderAt>) => router.state.location.search;

beforeEach(() => {
  calls = [];
  financeResponse = () => json(200, finance);
  sessionsReportResponse = () => json(200, sessionsReport);
  instructorsReportResponse = () => json(200, instructorsReport);
  studentsReportResponse = () => json(200, studentsReport);
  fetchMock = vi.spyOn(globalThis, 'fetch');
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('the reports workspace: access and frame', () => {
  it('has its own frame: the app header, the back item first, then the report pages', async () => {
    api(admin);
    renderAt('/reports');

    const nav = await screen.findByRole('navigation', { name: 'التقارير' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('title'))).toEqual([
      'التطبيق',
      'نظرة عامة',
      'الفلوس',
      'الحصص',
      'المدرسين',
      'الطلاب',
    ]);
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/',
      '/reports',
      '/reports/finance',
      '/reports/sessions',
      '/reports/instructors',
      '/reports/students',
    ]);
    // The same header as the app shell: the logo, the title and the academy.
    expect(screen.getByText('KidzzyCoders')).toBeInTheDocument();
    // The app shell's own navigation is not drawn, and the sidebar and its menu button are gone.
    expect(screen.queryByRole('navigation', { name: 'الأقسام' })).not.toBeInTheDocument();
    expect(document.getElementById('reports-sidebar')).toBeNull();
    expect(document.querySelector('[aria-expanded]')).toBeNull();
    expect(screen.queryByRole('button', { name: /القايمة/ })).not.toBeInTheDocument();
  });

  it('draws the report links like the app does: an icon, the label from sm up, a title', async () => {
    api(admin);
    renderAt('/reports/finance');
    const nav = await screen.findByRole('navigation', { name: 'التقارير' });
    const finance = within(nav).getByRole('link', { name: 'الفلوس' });
    expect(finance).toHaveAttribute('aria-current', 'page');
    expect(finance).toHaveAttribute('title', 'الفلوس');
    expect(finance.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(within(finance).getByText('الفلوس')).toHaveClass('sr-only', 'sm:not-sr-only');
    // Overview is the start of the others but is current only on itself.
    expect(within(nav).getByRole('link', { name: 'نظرة عامة' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('keeps the period on every report link, and the back item goes home without it', async () => {
    api(admin);
    const router = renderAt('/reports/finance?from=2026-11-02&to=2026-11-09');
    const nav = await screen.findByRole('navigation', { name: 'التقارير' });
    const period = '?from=2026-11-02&to=2026-11-09';
    expect(within(nav).getByRole('link', { name: 'نظرة عامة' })).toHaveAttribute(
      'href',
      `/reports${period}`,
    );
    expect(within(nav).getByRole('link', { name: 'الفلوس' })).toHaveAttribute(
      'href',
      `/reports/finance${period}`,
    );
    expect(within(nav).getByRole('link', { name: 'الحصص' })).toHaveAttribute(
      'href',
      `/reports/sessions${period}`,
    );
    expect(within(nav).getByRole('link', { name: 'المدرسين' })).toHaveAttribute(
      'href',
      `/reports/instructors${period}`,
    );
    const back = within(nav).getByRole('link', { name: 'التطبيق' });
    expect(back).toHaveAttribute('href', '/');

    await userEvent.click(back);
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(search(router)).toBe('');
  });

  it('is forbidden for an instructor, with no report request', async () => {
    api(instructorUser);
    renderAt('/reports/finance');
    expect(await screen.findByText(/مش مسموح/)).toBeInTheDocument();
    expect(callsTo('/reports/finance')).toHaveLength(0);
    expect(callsTo('/reports/overview')).toHaveLength(0);
  });

  it('sends a signed-out user to the login page, not to forbidden', async () => {
    // Everything is 401, the refresh included: the user is signed out.
    fetchMock.mockImplementation(() => Promise.resolve(problem(401, 'UNAUTHENTICATED')));
    const router = renderAt('/reports');
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
  });

  it('adds the reports link to the app navigation only for reports.read', async () => {
    api(admin);
    const first = renderAt('/');
    expect(await screen.findByRole('link', { name: 'التقارير' })).toHaveAttribute(
      'href',
      '/reports',
    );
    first.dispose();
  });

  it('does not show the reports link to an instructor', async () => {
    api(instructorUser);
    renderAt('/');
    await screen.findByRole('navigation', { name: 'الأقسام' });
    expect(screen.queryByRole('link', { name: 'التقارير' })).not.toBeInTheDocument();
  });
});

describe('the overview', () => {
  it('shows the round income, outflow, net and the average length', async () => {
    api(admin);
    renderAt('/reports');
    const card = async (label: string) =>
      (await screen.findByText(label)).parentElement?.textContent ?? '';
    expect(await card('دخل الدورة')).toContain('5,400.00');
    expect(await card('مصروفات الدورة')).toContain('3,000.00');
    expect(await card('صافي الدورة')).toContain('2,400.00');
    expect(await card('متوسط طول الدورة')).toContain('2.5 أسبوع');
  });

  it('says there is nothing to average when the average is null', async () => {
    fetchMock.mockImplementation((input) => {
      const path = new URL(String(input), 'http://localhost').pathname.replace('/api/v1', '');
      if (path === '/auth/me') return Promise.resolve(json(200, admin));
      return Promise.resolve(json(200, { ...overview, averageRoundWeeks: null }));
    });
    renderAt('/reports');
    const label = await screen.findByText('متوسط طول الدورة');
    expect(label.parentElement?.textContent).toContain('—');
  });
});

describe('the period filter', () => {
  it('defaults to this month: no params in the URL, and the API gets the whole month', async () => {
    api(admin);
    const router = renderAt('/reports/finance');
    await screen.findByText('دخل متوقع');
    expect(search(router)).toBe('');
    const today = localToday('Africa/Cairo');
    const [year, month] = today.split('-');
    const request = callsTo('/reports/finance')[0]!;
    expect(request.searchParams.get('from')).toBe(`${year}-${month}-01`);
    expect(request.searchParams.get('to')).toMatch(new RegExp(`^${year}-${month}-\\d\\d$`));
  });

  it('is kept in the URL and in the navigation links while moving between pages', async () => {
    api(admin);
    const router = renderAt('/reports?from=2026-11-02&to=2026-11-09');
    const nav = await screen.findByRole('navigation', { name: 'التقارير' });
    expect(within(nav).getByRole('link', { name: 'الفلوس' })).toHaveAttribute(
      'href',
      '/reports/finance?from=2026-11-02&to=2026-11-09',
    );

    await userEvent.click(within(nav).getByRole('link', { name: 'الفلوس' }));
    await screen.findByText('دخل متوقع');
    expect(router.state.location.pathname).toBe('/reports/finance');
    expect(search(router)).toBe('?from=2026-11-02&to=2026-11-09');
    const request = callsTo('/reports/finance').at(-1)!;
    expect(request.searchParams.get('from')).toBe('2026-11-02');
    expect(request.searchParams.get('to')).toBe('2026-11-09');

    await userEvent.click(within(nav).getByRole('link', { name: 'نظرة عامة' }));
    expect(router.state.location.pathname).toBe('/reports');
    expect(search(router)).toBe('?from=2026-11-02&to=2026-11-09');
  });

  it('sets today, last month and this month from the preset buttons', async () => {
    api(admin);
    const router = renderAt('/reports/finance?from=2026-11-02&to=2026-11-09');
    await screen.findByText('دخل متوقع');

    await userEvent.click(screen.getByRole('radio', { name: 'النهارده' }));
    const today = localToday('Africa/Cairo');
    expect(search(router)).toBe(`?from=${today}&to=${today}`);

    await userEvent.click(screen.getByRole('radio', { name: 'الشهر اللي فات' }));
    expect(search(router)).toMatch(/^\?from=\d{4}-\d\d-01&to=\d{4}-\d\d-\d\d$/);

    // This month is the default, so it clears the params.
    await userEvent.click(screen.getByRole('radio', { name: 'الشهر ده' }));
    expect(search(router)).toBe('');
  });

  it('edits the range with from and to dates', async () => {
    api(admin);
    const router = renderAt('/reports/finance?from=2026-11-02&to=2026-11-09');
    await screen.findByText('دخل متوقع');
    await userEvent.click(screen.getByRole('radio', { name: 'من / إلى' }));

    fireEvent.change(screen.getByLabelText('من'), { target: { value: '2026-10-01' } });
    expect(search(router)).toBe('?from=2026-10-01&to=2026-11-09');
  });

  it('says a range that ends before it starts, and does not ask the API', async () => {
    api(admin);
    renderAt('/reports/finance?from=2026-11-10&to=2026-11-09');
    expect(await screen.findByText('تاريخ البداية بعد تاريخ النهاية')).toBeInTheDocument();
    expect(callsTo('/reports/finance')).toHaveLength(0);
    expect(callsTo('/payments')).toHaveLength(0);
  });

  it('shows the Arabic message when the API refuses a period that is too long', async () => {
    financeResponse = () => problem(422, 'REPORT_PERIOD_TOO_LONG');
    api(admin);
    renderAt('/reports/finance?from=2025-01-01&to=2026-11-09');
    expect(await screen.findByText('الفترة طويلة. اختار فترة أقصاها 366 يوم')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'جرب تاني' })).toBeInTheDocument();
  });
});

describe('the finance report', () => {
  it('shows actual, expected with its note, and outstanding', async () => {
    api(admin);
    renderAt('/reports/finance');
    const value = async (label: string) =>
      (await screen.findByText(label)).parentElement?.textContent ?? '';

    expect(await value('دخل')).toContain('4,500.00');
    expect(await value('مصروفات')).toContain('1,500.00');
    expect(await value('الصافي')).toContain('3,000.00');
    expect(await value('دخل متوقع')).toContain('2,700.00');
    expect(await value('الصافي المتوقع')).toContain('300.00'); // negative: -300.00
    expect(
      screen.getByText('التوقع بيفترض إن مفيش طالب هيدخل أو يخرج ومفيش حصص تانية هتتلغي.'),
    ).toBeInTheDocument();
    expect(screen.getByText(/اتستبعد 2 طالب و1 مدرس وجروب/)).toBeInTheDocument();
    const students = await value('طلبة');
    expect(students).toContain('2,700.00');
    expect(students).toContain('3 دورة');
    expect(await value('مدرسين')).toContain('1,500.00');
  });

  it('lists the payments of the period with a link to each payee', async () => {
    api(admin);
    renderAt('/reports/finance?from=2026-11-02&to=2026-11-09');
    const table = await screen.findByRole('table');
    expect(within(table).getByRole('link', { name: 'Layla 1' })).toHaveAttribute(
      'href',
      '/students/st-1',
    );
    expect(within(table).getByRole('link', { name: 'Ana' })).toHaveAttribute(
      'href',
      '/instructors/ins-2',
    );
    expect(within(table).getByText('تحويل')).toBeInTheDocument();
    const request = callsTo('/payments')[0]!;
    expect(request.searchParams.get('from')).toBe('2026-11-02');
    expect(request.searchParams.get('to')).toBe('2026-11-09');
  });

  it('filters the payments by payee type and by method, kept in the URL', async () => {
    api(admin);
    const router = renderAt('/reports/finance');
    await screen.findByRole('table');

    await userEvent.selectOptions(screen.getByLabelText('المدفوع له'), 'instructor');
    await userEvent.selectOptions(screen.getByLabelText('طريقة الدفع'), 'transfer');
    expect(search(router)).toBe('?payeeType=instructor&method=transfer');
    await waitFor(() => {
      const request = callsTo('/payments').at(-1)!;
      expect(request.searchParams.get('payeeType')).toBe('instructor');
      expect(request.searchParams.get('method')).toBe('transfer');
    });

    await userEvent.selectOptions(screen.getByLabelText('طريقة الدفع'), '');
    expect(search(router)).toBe('?payeeType=instructor');
  });

  it('shows 50 rows per page by default, with 25 and 100 as choices', async () => {
    api(admin);
    const router = renderAt('/reports/finance');
    await screen.findByRole('table');
    expect(callsTo('/payments')[0]!.searchParams.get('pageSize')).toBe('50');
    expect(screen.getByLabelText('عدد الصفوف في الصفحة')).toHaveValue('50');
    expect(
      within(screen.getByLabelText('عدد الصفوف في الصفحة'))
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['25', '50', '100']);
    expect(search(router)).toBe('');

    await userEvent.selectOptions(screen.getByLabelText('عدد الصفوف في الصفحة'), '25');
    expect(search(router)).toBe('?pageSize=25');
    await waitFor(() =>
      expect(callsTo('/payments').at(-1)!.searchParams.get('pageSize')).toBe('25'),
    );

    await userEvent.selectOptions(screen.getByLabelText('عدد الصفوف في الصفحة'), '100');
    expect(search(router)).toBe('?pageSize=100');
    await waitFor(() =>
      expect(callsTo('/payments').at(-1)!.searchParams.get('pageSize')).toBe('100'),
    );

    await userEvent.selectOptions(screen.getByLabelText('عدد الصفوف في الصفحة'), '50');
    expect(search(router)).toBe('');
  });
});

describe('the sessions report', () => {
  const PERIOD = '?from=2026-11-01&to=2026-11-30';
  // The KPI cards sit in one region; the status filter and the table repeat some of the words.
  const kpi = async (label: string) => {
    const region = await screen.findByRole('region', { name: 'الحصص في الفترة' });
    return within(region).getByText(label).parentElement?.textContent ?? '';
  };

  it('is a page of the workspace, and its navigation link keeps the period', async () => {
    api(admin);
    const router = renderAt(`/reports${PERIOD}`);
    const nav = await screen.findByRole('navigation', { name: 'التقارير' });
    expect(within(nav).getByRole('link', { name: 'الحصص' })).toHaveAttribute(
      'href',
      `/reports/sessions${PERIOD}`,
    );

    await userEvent.click(within(nav).getByRole('link', { name: 'الحصص' }));
    await screen.findByText('نسبة الحضور');
    expect(router.state.location.pathname).toBe('/reports/sessions');
    expect(search(router)).toBe(PERIOD);
    const request = callsTo('/reports/sessions').at(-1)!;
    expect(request.searchParams.get('from')).toBe('2026-11-01');
    expect(request.searchParams.get('to')).toBe('2026-11-30');
  });

  it('is forbidden for an instructor, with no report request', async () => {
    api(instructorUser);
    renderAt('/reports/sessions');
    expect(await screen.findByText(/مش مسموح/)).toBeInTheDocument();
    expect(callsTo('/reports/sessions')).toHaveLength(0);
  });

  it('shows the six numbers', async () => {
    api(admin);
    renderAt(`/reports/sessions${PERIOD}`);
    expect(await kpi('اتعملت')).toContain('12');
    expect(await kpi('اتلغت')).toContain('3');
    expect(await kpi('مش متسجلة')).toContain('2');
    expect(await kpi('جاية')).toContain('9');
    expect(await kpi('نسبة الحضور')).toContain('87.5%');
    expect(await kpi('متوسط المدة الفعلية')).toContain('58 دقيقة');
  });

  it('shows a dash for a rate and an average that are null', async () => {
    sessionsReportResponse = () =>
      json(200, {
        ...sessionsReport,
        kpis: { ...sessionsReport.kpis, attendanceRate: null, averageActualDurationMin: null },
      });
    api(admin);
    renderAt(`/reports/sessions${PERIOD}`);
    expect(await kpi('نسبة الحضور')).toContain('—');
    expect(await kpi('متوسط المدة الفعلية')).toContain('—');
  });

  it('draws the buckets in a chart with a legend in words and day numbers', async () => {
    api(admin);
    renderAt(`/reports/sessions${PERIOD}`);
    const chart = await screen.findByRole('img', { name: /رسم بياني/ });
    const legend = screen.getByRole('list', { name: 'مفتاح الألوان' });
    for (const label of ['اتعملت', 'اتلغت', 'مش متسجلة', 'جاية']) {
      expect(within(legend).getByText(label)).toBeInTheDocument();
    }
    await waitFor(() => {
      const ticks = Array.from(
        chart.querySelectorAll('.recharts-xAxis .recharts-cartesian-axis-tick'),
      );
      expect(ticks.map((tick) => tick.textContent)).toEqual(['1', '2', '3']);
    });
  });

  it('says there is nothing to draw when no session is in the period', async () => {
    sessionsReportResponse = () =>
      json(200, {
        ...sessionsReport,
        buckets: sessionsReport.buckets.map((b) => ({
          ...b,
          held: 0,
          cancelled: 0,
          unmarked: 0,
          upcoming: 0,
        })),
      });
    api(admin);
    renderAt(`/reports/sessions${PERIOD}`);
    await screen.findByText('نسبة الحضور');
    expect(screen.queryByRole('img', { name: /رسم بياني/ })).not.toBeInTheDocument();
  });

  it('labels a long period by month name', async () => {
    sessionsReportResponse = () =>
      json(200, {
        ...sessionsReport,
        period: { from: '2026-09-01', to: '2026-12-31' },
        granularity: 'month',
        buckets: [
          { key: '2026-10', held: 4, cancelled: 0, unmarked: 0, upcoming: 0 },
          { key: '2026-11', held: 5, cancelled: 1, unmarked: 0, upcoming: 0 },
        ],
      });
    api(admin);
    renderAt('/reports/sessions?from=2026-09-01&to=2026-12-31');
    expect(await screen.findByRole('heading', { name: 'الحصص شهر بشهر' })).toBeInTheDocument();
    const chart = screen.getByRole('img', { name: /رسم بياني/ });
    await waitFor(() => {
      const ticks = Array.from(
        chart.querySelectorAll('.recharts-xAxis .recharts-cartesian-axis-tick'),
      );
      expect(ticks.map((tick) => tick.textContent)).toEqual(['أكتوبر', 'نوفمبر']);
    });
  });

  it('does not ask for a report when the range ends before it starts', async () => {
    api(admin);
    renderAt('/reports/sessions?from=2026-11-10&to=2026-11-01');
    await screen.findByText('تاريخ البداية بعد تاريخ النهاية');
    expect(callsTo('/reports/sessions')).toHaveLength(0);
    expect(callsTo('/sessions')).toHaveLength(0);
  });

  describe('the sessions table', () => {
    it('lists the sessions of the period, 50 per page, with the local-midnight instants', async () => {
      api(admin);
      renderAt(`/reports/sessions${PERIOD}`);
      const table = await screen.findByRole('table');
      const rows = within(table).getAllByRole('row');
      expect(rows).toHaveLength(3); // header + 2

      const request = callsTo('/sessions').at(-1)!;
      expect(request.searchParams.get('pageSize')).toBe('50');
      expect(request.searchParams.get('page')).toBe('1');
      // Cairo is UTC+2 in November: 1 Nov 00:00 is 31 Oct 22:00Z, and the end is 1 Dec 00:00.
      expect(request.searchParams.get('from')).toBe('2026-10-31T22:00:00.000Z');
      expect(request.searchParams.get('to')).toBe('2026-11-30T22:00:00.000Z');

      const first = within(rows[1]!);
      expect(first.getByText('Scratch A')).toBeInTheDocument();
      expect(first.getByText('Ana')).toBeInTheDocument();
      expect(first.getByText('اتعملت')).toBeInTheDocument();
      expect(first.getByText('Loops')).toBeInTheDocument();
      expect(first.getByText('ساعة و5 دقايق')).toBeInTheDocument();
      expect(first.getByRole('link')).toHaveAttribute('href', '/sessions/s1');
      expect(within(rows[2]!).getByText('اتلغت')).toBeInTheDocument();
    });

    it('offers 25, 50 and 100 rows per page', async () => {
      api(admin);
      const router = renderAt(`/reports/sessions${PERIOD}`);
      await screen.findByRole('table');
      await userEvent.selectOptions(screen.getByLabelText('عدد الصفوف في الصفحة'), '25');
      expect(search(router)).toContain('pageSize=25');
      await waitFor(() =>
        expect(callsTo('/sessions').at(-1)!.searchParams.get('pageSize')).toBe('25'),
      );
    });

    it('filters by group, instructor and status, kept in the URL', async () => {
      api(admin);
      const router = renderAt(`/reports/sessions${PERIOD}`);
      await screen.findByRole('table');
      await screen.findByRole('option', { name: 'Scratch A' });
      await screen.findByRole('option', { name: 'Ana' });

      await userEvent.selectOptions(screen.getByLabelText('المجموعة'), 'g1');
      await userEvent.selectOptions(screen.getByLabelText('المدرس'), 'ana-id');
      await userEvent.selectOptions(screen.getByLabelText('الحالة'), 'held');

      expect(search(router)).toContain('groupId=g1');
      expect(search(router)).toContain('instructorId=ana-id');
      expect(search(router)).toContain('status=held');
      await waitFor(() => {
        const request = callsTo('/sessions').at(-1)!;
        expect(request.searchParams.get('groupId')).toBe('g1');
        expect(request.searchParams.get('instructorId')).toBe('ana-id');
        expect(request.searchParams.get('status')).toBe('held');
      });
    });
  });
});

describe('the instructors report', () => {
  const PERIOD = '?from=2026-11-01&to=2026-11-30';
  const kpi = async (label: string) => {
    const region = await screen.findByRole('region', { name: 'المدرسين في الفترة' });
    return within(region).getByText(label).parentElement?.textContent ?? '';
  };
  /** The names in the first column, in the order the table shows them. */
  const order = async () => {
    const table = await screen.findByRole('table');
    return within(table)
      .getAllByRole('row')
      .slice(1)
      .map((tableRow) => within(tableRow).getAllByRole('cell')[0]!.textContent);
  };
  const rowOf = async (name: string) => {
    const table = await screen.findByRole('table');
    return within(table)
      .getAllByRole('row')
      .find((tableRow) => within(tableRow).queryAllByText(name, { exact: false }).length > 0)!;
  };

  it('is a page of the workspace, and its navigation link keeps the period', async () => {
    api(admin);
    const router = renderAt(`/reports${PERIOD}`);
    const nav = await screen.findByRole('navigation', { name: 'التقارير' });
    expect(within(nav).getByRole('link', { name: 'المدرسين' })).toHaveAttribute(
      'href',
      `/reports/instructors${PERIOD}`,
    );

    await userEvent.click(within(nav).getByRole('link', { name: 'المدرسين' }));
    await screen.findByText('مدرسين نشطين');
    expect(router.state.location.pathname).toBe('/reports/instructors');
    expect(search(router)).toBe(PERIOD);
    const request = callsTo('/reports/instructors').at(-1)!;
    expect(request.searchParams.get('from')).toBe('2026-11-01');
    expect(request.searchParams.get('to')).toBe('2026-11-30');
  });

  it('is forbidden for an instructor, with no report request', async () => {
    api(instructorUser);
    renderAt('/reports/instructors');
    expect(await screen.findByText(/مش مسموح/)).toBeInTheDocument();
    expect(callsTo('/reports/instructors')).toHaveLength(0);
  });

  it('does not ask for a report when the range ends before it starts', async () => {
    api(admin);
    renderAt('/reports/instructors?from=2026-11-10&to=2026-11-01');
    await screen.findByText('تاريخ البداية بعد تاريخ النهاية');
    expect(callsTo('/reports/instructors')).toHaveLength(0);
  });

  it('shows the six totals', async () => {
    api(admin);
    renderAt(`/reports/instructors${PERIOD}`);
    expect(await kpi('مدرسين نشطين')).toContain('2');
    expect(await kpi('حصص اتعملت')).toContain('12');
    expect(await kpi('ساعات التدريس الفعلية')).toContain('15 ساعة و5 دقايق');
    expect(await kpi('اتدفع للمدرسين')).toContain('3,000.00');
    const due = await kpi('مستحق دلوقتي');
    expect(due).toContain('2,700.00');
    expect(due).toContain('2 دورة مستحقة');
    expect(await kpi('متوقع صرفه في الفترة')).toContain('5,000.00');
  });

  it('shows every row, most held sessions first by default', async () => {
    api(admin);
    renderAt(`/reports/instructors${PERIOD}`);
    expect((await order()).map((cell) => cell?.replace('غير نشط', ''))).toEqual([
      'Ana',
      'Omar',
      'Zed',
    ]);
    expect(screen.getByRole('columnheader', { name: 'اتعملت' })).toHaveAttribute(
      'aria-sort',
      'descending',
    );
  });

  it('marks a waiting instructor (SCRUM-89)', async () => {
    api(admin);
    instructorsReportResponse = () =>
      json(200, {
        ...instructorsReport,
        rows: instructorsReport.rows.map((row) =>
          row.name === 'Omar' ? { ...row, status: 'waiting' } : row,
        ),
      });
    renderAt(`/reports/instructors${PERIOD}`);
    expect(within(await rowOf('Omar')).getByText('في الانتظار')).toBeInTheDocument();
    expect(within(await rowOf('Ana')).queryByText('في الانتظار')).not.toBeInTheDocument();
  });

  it('marks an inactive instructor and says how many held sessions have no actual time', async () => {
    api(admin);
    renderAt(`/reports/instructors${PERIOD}`);
    const zed = await rowOf('Zed');
    expect(within(zed).getByText('غير نشط')).toBeInTheDocument();
    const ana = await rowOf('Ana');
    expect(within(ana).getByText('10 ساعات')).toBeInTheDocument(); // 600 minutes
    expect(within(ana).getByText(/2 من غير وقت فعلي/)).toBeInTheDocument();
    expect(within(ana).getByText('87.5%')).toBeInTheDocument();
    const omar = await rowOf('Omar');
    expect(within(omar).queryByText(/من غير وقت فعلي/)).not.toBeInTheDocument();
    expect(within(omar).getByText('—')).toBeInTheDocument(); // no attendance rate
  });

  it('sorts by a column that is pressed, flips it on a second press, and keeps it in the URL', async () => {
    api(admin);
    const router = renderAt(`/reports/instructors${PERIOD}`);
    await screen.findByRole('table');

    await userEvent.click(screen.getByRole('button', { name: 'اتعملت' }));
    expect(search(router)).toContain('sort=held%3Aasc');
    expect((await order()).map((cell) => cell?.replace('غير نشط', ''))).toEqual([
      'Zed',
      'Omar',
      'Ana',
    ]);
    expect(screen.getByRole('columnheader', { name: 'اتعملت' })).toHaveAttribute(
      'aria-sort',
      'ascending',
    );

    // Another column starts with the highest first; equal amounts fall back to the name.
    await userEvent.click(screen.getByRole('button', { name: 'اتدفع' }));
    expect(search(router)).toContain('sort=paid%3Adesc');
    expect((await order()).map((cell) => cell?.replace('غير نشط', ''))).toEqual([
      'Ana',
      'Omar',
      'Zed',
    ]);
    expect(screen.getByRole('columnheader', { name: 'اتعملت' })).toHaveAttribute(
      'aria-sort',
      'none',
    );

    await userEvent.click(screen.getByRole('button', { name: 'المدرس' }));
    expect((await order()).map((cell) => cell?.replace('غير نشط', ''))).toEqual([
      'Ana',
      'Omar',
      'Zed',
    ]);
    expect(search(router)).toContain('sort=name%3Aasc');
  });

  it('starts from the sort in the URL', async () => {
    api(admin);
    renderAt(`/reports/instructors${PERIOD}&sort=expected%3Aasc`);
    expect((await order()).map((cell) => cell?.replace('غير نشط', ''))).toEqual([
      'Zed',
      'Omar',
      'Ana',
    ]);
  });

  it('opens the instructor, and their sessions with the same period', async () => {
    api(admin);
    const router = renderAt(`/reports/instructors${PERIOD}`);
    const ana = await rowOf('Ana');
    expect(within(ana).getByRole('link', { name: 'فتح المدرس' })).toHaveAttribute(
      'href',
      '/instructors/ana-id',
    );
    const sessions = within(ana).getByRole('link', { name: 'حصصه' });
    expect(sessions).toHaveAttribute(
      'href',
      '/reports/sessions?from=2026-11-01&to=2026-11-30&instructorId=ana-id',
    );

    await userEvent.click(sessions);
    await screen.findByText('نسبة الحضور');
    expect(router.state.location.pathname).toBe('/reports/sessions');
    expect(search(router)).toBe('?from=2026-11-01&to=2026-11-30&instructorId=ana-id');
    await waitFor(() =>
      expect(callsTo('/sessions').at(-1)!.searchParams.get('instructorId')).toBe('ana-id'),
    );
    expect(callsTo('/reports/sessions').at(-1)!.searchParams.get('from')).toBe('2026-11-01');
  });

  it('hides "open the instructor" without instructors.read, but keeps their sessions', async () => {
    api({
      ...admin,
      permissions: admin.permissions.filter((key) => key !== 'instructors.read:any'),
    });
    renderAt(`/reports/instructors${PERIOD}`);
    const ana = await rowOf('Ana');
    expect(within(ana).queryByRole('link', { name: 'فتح المدرس' })).not.toBeInTheDocument();
    expect(within(ana).getByRole('link', { name: 'حصصه' })).toBeInTheDocument();
  });

  it('keeps the filter of an inactive instructor on the sessions report', async () => {
    api(admin);
    const inactive = '11111111-1111-4111-8111-111111111111';
    renderAt(`/reports/sessions${PERIOD}&instructorId=${inactive}`);
    await screen.findByRole('table');
    expect(screen.getByLabelText('المدرس')).toHaveValue(inactive);
    expect(screen.getByRole('option', { name: 'مدرس غير نشط' })).toBeInTheDocument();
    await waitFor(() =>
      expect(callsTo('/sessions').at(-1)!.searchParams.get('instructorId')).toBe(inactive),
    );
  });

  it('drops an instructor id that is neither listed nor well formed', async () => {
    api(admin);
    renderAt(`/reports/sessions${PERIOD}&instructorId=nobody`);
    await screen.findByRole('table');
    expect(callsTo('/sessions').at(-1)!.searchParams.get('instructorId')).toBeNull();
  });
});

describe('the students report', () => {
  const PERIOD = '?from=2026-11-01&to=2026-11-30';
  const kpi = async (label: string) => {
    const region = await screen.findByRole('region', { name: 'الطلاب في الفترة' });
    return within(region).getByText(label).parentElement?.textContent ?? '';
  };
  /** The names in the first column, in the order the table shows them (the badge text removed). */
  const order = async () => {
    const table = await screen.findByRole('table');
    return within(table)
      .getAllByRole('row')
      .slice(1)
      .map((tableRow) =>
        within(tableRow).getAllByRole('cell')[0]!.textContent!.replace('غير نشط', ''),
      );
  };
  const manyStudents = (count: number): StudentsReport => ({
    ...studentsReport,
    rows: Array.from({ length: count }, (_, index) => ({
      ...studentsReport.rows[3]!,
      studentId: `kid-${index}`,
      name: `Kid ${String(index).padStart(2, '0')}`,
    })),
  });

  it('is a page of the workspace with its icon, and its link keeps the period', async () => {
    api(admin);
    const router = renderAt(`/reports${PERIOD}`);
    const nav = await screen.findByRole('navigation', { name: 'التقارير' });
    expect(within(nav).getByRole('link', { name: 'الطلاب' })).toHaveAttribute(
      'href',
      `/reports/students${PERIOD}`,
    );

    await userEvent.click(within(nav).getByRole('link', { name: 'الطلاب' }));
    await screen.findByText('نسبة الحضور');
    expect(router.state.location.pathname).toBe('/reports/students');
    expect(search(router)).toBe(PERIOD);
    const request = callsTo('/reports/students').at(-1)!;
    expect(request.searchParams.get('from')).toBe('2026-11-01');
    expect(request.searchParams.get('to')).toBe('2026-11-30');
  });

  it('is forbidden for an instructor, with no report request', async () => {
    api(instructorUser);
    renderAt('/reports/students');
    expect(await screen.findByText(/مش مسموح/)).toBeInTheDocument();
    expect(callsTo('/reports/students')).toHaveLength(0);
  });

  it('does not ask for a report when the range ends before it starts', async () => {
    api(admin);
    renderAt('/reports/students?from=2026-11-10&to=2026-11-01');
    await screen.findByText('تاريخ البداية بعد تاريخ النهاية');
    expect(callsTo('/reports/students')).toHaveLength(0);
  });

  it('shows the nine numbers', async () => {
    api(admin);
    renderAt(`/reports/students${PERIOD}`);
    expect(await kpi('طلاب نشطين')).toContain('12');
    expect(await kpi('انضموا في الفترة')).toContain('3');
    expect(await kpi('سابوا في الفترة')).toContain('2');
    expect(await kpi('حضور')).toContain('40');
    expect(await kpi('غياب')).toContain('10');
    expect(await kpi('نسبة الحضور')).toContain('80%');
    expect(await kpi('متوسط الأداء')).toContain('4.2 / 5');
    expect(await kpi('متوسط الواجب')).toContain('3.8 / 5');
    expect(await kpi('غياب متكرر')).toContain('2');
  });

  it('shows a dash for a rate and ratings that are null', async () => {
    studentsReportResponse = () =>
      json(200, {
        ...studentsReport,
        kpis: {
          ...studentsReport.kpis,
          attendanceRate: null,
          averagePerformance: null,
          averageHomework: null,
        },
      });
    api(admin);
    renderAt(`/reports/students${PERIOD}`);
    expect(await kpi('نسبة الحضور')).toContain('—');
    expect(await kpi('متوسط الأداء')).toContain('—');
    expect(await kpi('متوسط الواجب')).toContain('—');
  });

  it('draws present and absent per day, with a legend in words', async () => {
    api(admin);
    renderAt(`/reports/students${PERIOD}`);
    const chart = await screen.findByRole('img', { name: /رسم بياني/ });
    const legend = screen.getByRole('list', { name: 'مفتاح الألوان' });
    expect(within(legend).getByText('حضر')).toBeInTheDocument();
    expect(within(legend).getByText('غاب')).toBeInTheDocument();
    await waitFor(() => {
      const ticks = Array.from(
        chart.querySelectorAll('.recharts-xAxis .recharts-cartesian-axis-tick'),
      );
      expect(ticks.map((tick) => tick.textContent)).toEqual(['1', '2', '3']);
    });
  });

  it('says there is nothing to draw when no attendance was marked in the period', async () => {
    studentsReportResponse = () =>
      json(200, {
        ...studentsReport,
        buckets: studentsReport.buckets.map((b) => ({ ...b, present: 0, absent: 0 })),
      });
    api(admin);
    renderAt(`/reports/students${PERIOD}`);
    await screen.findByText('نسبة الحضور');
    expect(screen.queryByRole('img', { name: /رسم بياني/ })).not.toBeInTheDocument();
    expect(screen.getByText('مفيش حضور مسجل في الفترة دي')).toBeInTheDocument();
  });

  describe('the table', () => {
    it('shows every row, the longest absence streak first by default', async () => {
      api(admin);
      renderAt(`/reports/students${PERIOD}`);
      expect(await order()).toEqual(['Ana', 'Zed', 'Omar', 'Dina']);
      expect(screen.getByRole('columnheader', { name: 'غياب ورا بعض' })).toHaveAttribute(
        'aria-sort',
        'descending',
      );
    });

    it('shows the group, the streak badge, the last present date, ratings and the cycle', async () => {
      api(admin);
      renderAt(`/reports/students${PERIOD}`);
      await screen.findByRole('table');
      const rows = within(screen.getByRole('table')).getAllByRole('row');
      const ana = within(rows[1]!);
      expect(ana.getByText('Scratch A')).toBeInTheDocument();
      expect(ana.getByText('غياب متكرر')).toBeInTheDocument(); // streak 4
      expect(ana.getByText('62.5%')).toBeInTheDocument();
      expect(ana.getByText('2/4')).toBeInTheDocument();
      expect(ana.getByText('شغالة')).toBeInTheDocument();
      const zed = within(rows[2]!);
      expect(zed.getByText('غير نشط')).toBeInTheDocument();
      expect(zed.getByText('مستحقة')).toBeInTheDocument();
      expect(zed.getAllByText('—').length).toBeGreaterThanOrEqual(3); // no group, no rate, never present
      const omar = within(rows[3]!);
      expect(omar.queryByText('غياب متكرر')).not.toBeInTheDocument(); // streak 1
    });

    it('sorts by a pressed column, flips it, and keeps the sort in the URL', async () => {
      api(admin);
      const router = renderAt(`/reports/students${PERIOD}`);
      await screen.findByRole('table');

      await userEvent.click(screen.getByRole('button', { name: 'الطالب' }));
      expect(search(router)).toContain('sort=name%3Aasc');
      expect(await order()).toEqual(['Ana', 'Dina', 'Omar', 'Zed']);

      await userEvent.click(screen.getByRole('button', { name: 'الطالب' }));
      expect(search(router)).toContain('sort=name%3Adesc');
      expect(await order()).toEqual(['Zed', 'Omar', 'Dina', 'Ana']);

      await userEvent.click(screen.getByRole('button', { name: 'الحضور' }));
      expect(search(router)).toContain('sort=attendanceRate%3Adesc');
      // Zed has no rate (no attendance), so he is last whichever way it is sorted.
      expect((await order()).at(-1)).toBe('Zed');
    });

    it('starts from the sort in the URL', async () => {
      api(admin);
      renderAt(`/reports/students${PERIOD}&sort=present%3Aasc`);
      expect((await order())[0]).toBe('Zed');
      expect(screen.getByRole('columnheader', { name: 'حضر' })).toHaveAttribute(
        'aria-sort',
        'ascending',
      );
    });

    it('filters by group, by active flag and by repeated absence, kept in the URL', async () => {
      api(admin);
      const router = renderAt(`/reports/students${PERIOD}`);
      await screen.findByRole('table');

      await userEvent.selectOptions(screen.getByLabelText('الجروب'), 'g1');
      expect(search(router)).toContain('group=g1');
      expect(await order()).toEqual(['Ana', 'Dina']);

      await userEvent.selectOptions(screen.getByLabelText('الجروب'), '');
      await userEvent.selectOptions(screen.getByLabelText('الحالة'), 'false');
      expect(search(router)).toContain('active=false');
      expect(await order()).toEqual(['Zed']);

      await userEvent.selectOptions(screen.getByLabelText('الحالة'), '');
      await userEvent.selectOptions(screen.getByLabelText('غياب متكرر'), '1');
      expect(search(router)).toContain('repeated=1');
      expect(await order()).toEqual(['Ana', 'Zed']);
    });

    it('starts from the filters in the URL', async () => {
      api(admin);
      renderAt(`/reports/students${PERIOD}&group=g2&active=true`);
      expect(await order()).toEqual(['Omar']);
      expect(screen.getByLabelText('الجروب')).toHaveValue('g2');
      expect(screen.getByLabelText('الحالة')).toHaveValue('true');
    });

    it('is filtered by the repeated-absence card, with the period kept', async () => {
      api(admin);
      const router = renderAt(`/reports/students${PERIOD}`);
      expect(await order()).toHaveLength(4);

      const card = screen.getByRole('link', { name: 'غياب متكرر' });
      await userEvent.click(card);
      expect(search(router)).toContain('repeated=1');
      expect(search(router)).toContain('from=2026-11-01');
      expect(await order()).toEqual(['Ana', 'Zed']);
      expect(screen.getByLabelText('غياب متكرر')).toHaveValue('1');
    });

    it('shows 50 rows per page by default, with 25 and 100 to pick, and pages the rest', async () => {
      studentsReportResponse = () => json(200, manyStudents(60));
      api(admin);
      const router = renderAt(`/reports/students${PERIOD}`);
      expect(await order()).toHaveLength(50);
      expect(search(router)).not.toContain('pageSize');

      await userEvent.click(screen.getByRole('button', { name: /التالي/ }));
      expect(await order()).toHaveLength(10);

      await userEvent.selectOptions(screen.getByLabelText('عدد الصفوف في الصفحة'), '25');
      expect(search(router)).toContain('pageSize=25');
      expect(await order()).toHaveLength(25);

      await userEvent.selectOptions(screen.getByLabelText('عدد الصفوف في الصفحة'), '100');
      expect(await order()).toHaveLength(60);
    }, 20_000);

    it('opens the student from the row, and shows the name alone without students.read', async () => {
      api(admin);
      renderAt(`/reports/students${PERIOD}`);
      const table = await screen.findByRole('table');
      expect(within(table).getByRole('link', { name: 'Ana' })).toHaveAttribute(
        'href',
        '/students/id-ana',
      );
    });

    it('does not link the name without students.read', async () => {
      api({
        ...admin,
        permissions: admin.permissions.filter((key) => key !== 'students.read:any'),
      });
      renderAt(`/reports/students${PERIOD}`);
      const table = await screen.findByRole('table');
      expect(within(table).queryByRole('link', { name: 'Ana' })).not.toBeInTheDocument();
      expect(within(table).getByText('Ana')).toBeInTheDocument();
    });

    it('says so when no row passes the filters', async () => {
      api(admin);
      renderAt(`/reports/students${PERIOD}&group=g2&repeated=1`);
      expect(await screen.findByText('مفيش طلاب بالفلتر ده')).toBeInTheDocument();
    });
  });
});
