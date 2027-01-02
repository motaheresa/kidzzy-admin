import type {
  IntegrationKey,
  Me,
  Page,
  Session,
  SessionEvaluation,
  SessionEvaluationSummary,
} from '@kidzzy/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { AppProviders } from './providers';
import { routes } from './router';

// SCRUM-90 through the real routes, with the API mocked at fetch: the admin's session
// evaluations and integration keys.

const admin: Me = {
  id: 'admin-1',
  name: 'Mohamed',
  email: 'admin@test.local',
  phone: null,
  roles: ['Admin'],
  permissions: [
    'session_evaluations.read:any',
    'session_evaluations.manage:any',
    'integrations.manage:any',
    'groups.read:any',
    'instructors.read:any',
    'sessions.read:any',
  ],
  pendingEvaluations: 0,
  status: 'active',
  academy: { id: 'a1', name: 'KidzzyCoders', timezone: 'Africa/Cairo' },
};
const instructor: Me = {
  ...admin,
  id: 'ana-id',
  roles: ['Instructor'],
  permissions: ['session_evaluations.read:own', 'sessions.read:own', 'groups.read:own'],
};

const summary: SessionEvaluationSummary = {
  id: 'ev-1',
  meetCode: 'abc-defg-hij',
  recordedAt: '2027-01-10T15:05:00.000Z',
  score: 82,
  band: 'good',
  session: {
    id: 'ses-1',
    scheduledAt: '2027-01-10T15:00:00.000Z',
    sessionNumber: 4,
    group: { id: 'g1', name: 'Scratch A' },
  },
  instructor: { id: 'ana-id', name: 'Ana' },
  linkedManually: false,
};
const unlinked: SessionEvaluationSummary = {
  ...summary,
  id: 'ev-2',
  meetCode: 'zzz-zzzz-zzz',
  band: 'needs_review',
  score: 40,
  session: null,
  instructor: null,
};
const detail: SessionEvaluation = {
  ...summary,
  criteria: [{ name: 'Clarity', weight: 40, score: 8 }],
  adminReport: '# تقرير\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n<script>alert(1)</script>',
  instructorReport: 'شغل **كويس**',
  recordingUrl: 'https://drive.google.com/x',
  linkedAt: '2027-01-10T20:00:00.000Z',
  createdAt: '2027-01-10T20:00:00.000Z',
};
const heldSession = (id: string, scheduledAt: string, sessionNumber: number): Session => ({
  id,
  group: { id: 'g1', name: 'Scratch A' },
  instructorId: 'ana-id',
  instructorName: 'Ana',
  scheduledAt,
  durationMin: 60,
  status: 'held',
  sessionNumber,
  isMakeup: false,
  compensatesSessionId: null,
  cancelReason: null,
  topic: 'Loops',
  actualStartedAt: null,
  actualEndedAt: null,
  actualDurationMin: null,
  meetCode: 'abc-defg-hij',
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const problem = (status: number, code: string) =>
  json(status, { type: 'about:blank', title: 'Error', status, code });
const page = <T,>(data: T[]): Page<T> => ({
  data,
  meta: { page: 1, pageSize: 20, total: data.length },
});

type Handler = (url: URL, body: unknown) => Response;
let fetchMock: MockInstance<typeof fetch>;
let calls: { method: string; url: URL; body: unknown }[];

function api(me: Me, handlers: Record<string, Handler> = {}) {
  fetchMock.mockImplementation((input, init = {}) => {
    const url = new URL(String(input), 'http://localhost');
    const method = init.method ?? 'GET';
    const path = url.pathname.replace('/api/v1', '');
    const body: unknown = init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, url, body });
    if (path === '/auth/me') return Promise.resolve(json(200, me));
    if (path === '/groups/options' || (path === '/groups' && method === 'GET'))
      return Promise.resolve(json(200, page([{ id: 'g1', name: 'Scratch A' }])));
    if (path === '/instructors' && method === 'GET')
      return Promise.resolve(json(200, page([{ id: 'ana-id', name: 'Ana' }])));
    const handler = handlers[`${method} ${path}`];
    return Promise.resolve(handler ? handler(url, body) : problem(404, 'NOT_FOUND'));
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

const evaluationCalls = () =>
  calls.filter((c) => c.method === 'GET' && c.url.pathname.endsWith('/session-evaluations'));

beforeEach(() => {
  calls = [];
  fetchMock = vi.spyOn(globalThis, 'fetch');
});
afterEach(() => vi.restoreAllMocks());

describe('the session evaluations list', () => {
  it('is in the nav for the admin, and lists the score, band, group and instructor', async () => {
    api(admin, { 'GET /session-evaluations': () => json(200, page([summary, unlinked])) });
    renderAt('/session-evaluations');
    const nav = await screen.findByRole('navigation', { name: 'الأقسام' });
    expect(within(nav).getByRole('link', { name: 'تقييمات السيشنز' })).toHaveAttribute(
      'href',
      '/session-evaluations',
    );
    const rows = await screen.findAllByRole('row');
    expect(rows[1]).toHaveTextContent('82/100');
    expect(rows[1]).toHaveTextContent('كويس');
    expect(rows[1]).toHaveTextContent('Scratch A');
    expect(rows[1]).toHaveTextContent('Ana');
    expect(rows[2]).toHaveTextContent('مش متربط');
    expect(rows[2]).toHaveTextContent('محتاج مراجعة');
  });

  it('keeps the filters in the URL and sends them', async () => {
    api(admin, { 'GET /session-evaluations': () => json(200, page([summary])) });
    const router = renderAt('/session-evaluations');
    const user = userEvent.setup();
    await screen.findAllByRole('row');

    await user.selectOptions(screen.getByLabelText('الربط'), 'unlinked');
    await user.selectOptions(screen.getByLabelText('التقدير'), 'needs_review');
    await waitFor(() =>
      expect(new URLSearchParams(router.state.location.search).get('band')).toBe('needs_review'),
    );
    expect(new URLSearchParams(router.state.location.search).get('linked')).toBe('unlinked');
    await waitFor(() => {
      const last = evaluationCalls().at(-1)?.url.searchParams;
      expect(last?.get('linked')).toBe('false');
      expect(last?.get('band')).toBe('needs_review');
    });
  });

  it('is hidden from an instructor, whose route shows the forbidden page', async () => {
    api(instructor);
    renderAt('/session-evaluations');
    expect(await screen.findByText(/مش مسموح/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'تقييمات السيشنز' })).not.toBeInTheDocument();
    expect(evaluationCalls()).toHaveLength(0);
  });
});

describe('an evaluation', () => {
  it('renders both reports as markdown, with raw HTML kept as text', async () => {
    api(admin, { 'GET /session-evaluations/ev-1': () => json(200, detail) });
    renderAt('/session-evaluations/ev-1');
    expect(await screen.findByRole('heading', { name: 'تقرير' })).toBeInTheDocument();
    expect(screen.getAllByRole('table').length).toBeGreaterThan(1);
    expect(screen.getByText('كويس', { selector: 'strong' })).toBeInTheDocument();
    expect(document.querySelector('script')).toBeNull();
    expect(screen.getByText(/<script>alert\(1\)<\/script>/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /طباعة او PDF/ })).toBeInTheDocument();
  });

  it('relinks it to a Held session chosen by group', async () => {
    api(admin, {
      'GET /session-evaluations/ev-1': () => json(200, detail),
      'GET /sessions': () =>
        json(
          200,
          page([
            heldSession('ses-1', '2027-01-10T15:00:00.000Z', 4),
            heldSession('ses-0', '2027-01-03T15:00:00.000Z', 3),
          ]),
        ),
      'POST /session-evaluations/ev-1/link': () =>
        json(200, {
          ...detail,
          session: { ...detail.session!, id: 'ses-0', sessionNumber: 3 },
          linkedManually: true,
        }),
    });
    renderAt('/session-evaluations/ev-1');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'غيّر الحصة' }));
    const dialog = screen.getByRole('alertdialog');
    await waitFor(() => expect(within(dialog).getByLabelText('الحصة')).not.toBeDisabled());
    await user.selectOptions(within(dialog).getByLabelText('الحصة'), 'ses-0');
    await user.click(within(dialog).getByRole('button', { name: 'اربط' }));

    await waitFor(() =>
      expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ sessionId: 'ses-0' }),
    );
    const sessionsCall = calls.find((c) => c.url.pathname.endsWith('/sessions'));
    expect(sessionsCall?.url.searchParams.get('status')).toBe('held');
    expect(sessionsCall?.url.searchParams.get('groupId')).toBe('g1');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  });
});

describe('the card on the session page', () => {
  const sessionPath = '/sessions/ses-1';
  const held = heldSession('ses-1', '2027-01-10T15:00:00.000Z', 4);

  it('shows the admin the session’s evaluation', async () => {
    api(admin, {
      [`GET ${sessionPath}`]: () => json(200, held),
      [`GET ${sessionPath}/attendance`]: () => json(200, { sessionId: 'ses-1', records: [] }),
      'GET /session-evaluations': (url) =>
        json(200, page(url.searchParams.get('sessionId') === 'ses-1' ? [summary] : [])),
    });
    renderAt(sessionPath);
    expect(await screen.findByText('تقييم الحصة')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /افتح التقييم/ })).toHaveAttribute(
      'href',
      '/session-evaluations/ev-1',
    );
  });

  it('is not shown, nor asked for, to an instructor', async () => {
    api(
      { ...instructor, permissions: [...instructor.permissions, 'attendance.read:own'] },
      {
        [`GET ${sessionPath}`]: () => json(200, held),
        [`GET ${sessionPath}/attendance`]: () => json(200, { sessionId: 'ses-1', records: [] }),
      },
    );
    renderAt(sessionPath);
    expect(await screen.findByText('Loops')).toBeInTheDocument();
    expect(screen.queryByText('تقييم الحصة')).not.toBeInTheDocument();
    expect(evaluationCalls()).toHaveLength(0);
  });
});

describe('integration keys', () => {
  const key: IntegrationKey = {
    id: 'k1',
    name: 'Nightly',
    prefix: 'kc_abcdefgh',
    createdAt: '2027-01-02T10:00:00.000Z',
    lastUsedAt: null,
    revokedAt: null,
  };

  it('creates a key and shows it once, with a copy button', async () => {
    let keys: IntegrationKey[] = [];
    api(admin, {
      'GET /integration-keys': () => json(200, { data: keys }),
      'POST /integration-keys': (_url, body) => {
        keys = [{ ...key, name: (body as { name: string }).name }];
        return json(201, { ...keys[0], key: 'kc_abcdefgh_the-secret-part' });
      },
    });
    renderAt('/settings/integration-keys');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'مفتاح جديد' }));
    await user.type(screen.getByLabelText('اسم المفتاح'), 'Nightly');
    await user.click(screen.getByRole('button', { name: 'اعمل المفتاح' }));

    expect(await screen.findByText('kc_abcdefgh_the-secret-part')).toBeInTheDocument();
    expect(screen.getByText(/بيتعرض مرة واحدة بس/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'نسخ' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'تمام' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(screen.queryByText('kc_abcdefgh_the-secret-part')).not.toBeInTheDocument();
    expect(await screen.findByText('kc_abcdefgh…')).toBeInTheDocument();
  });

  it('revokes after a confirmation', async () => {
    let keys = [key];
    api(admin, {
      'GET /integration-keys': () => json(200, { data: keys }),
      'POST /integration-keys/k1/revoke': () => {
        keys = [{ ...key, revokedAt: '2027-01-02T11:00:00.000Z' }];
        return json(200, keys[0]);
      },
    });
    renderAt('/settings/integration-keys');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'الغي Nightly' }));
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    await user.click(screen.getByRole('button', { name: 'ايوه، الغيه' }));
    expect(await screen.findByText('اتلغى')).toBeInTheDocument();
  });

  it('is hidden from an instructor', async () => {
    api(instructor);
    renderAt('/settings/integration-keys');
    expect(await screen.findByText(/مش مسموح/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'مفاتيح الربط' })).not.toBeInTheDocument();
  });
});
