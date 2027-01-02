import type { Me, Page, Student } from '@kidzzy/shared';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { AppProviders } from './providers';
import { routes } from './router';

// SCRUM-89 through the real routes, with the API mocked at fetch: an account on the waiting list
// sees only the waiting screen, until the admin activates it.

const instructor: Me = {
  id: 'ana-id',
  name: 'Ana',
  email: 'ana@test.local',
  phone: null,
  roles: ['Instructor'],
  permissions: ['students.read:own', 'groups.read:own'],
  pendingEvaluations: 0,
  status: 'active',
  academy: { id: 'a1', name: 'KidzzyCoders', timezone: 'Africa/Cairo' },
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const problem = (status: number, code: string) =>
  json(status, { type: 'about:blank', title: 'Error', status, code });
const noContent = () => new Response(null, { status: 204 });
const emptyPage = <T,>(): Page<T> => ({ data: [], meta: { page: 1, pageSize: 20, total: 0 } });

let fetchMock: MockInstance<typeof fetch>;
let calls: { method: string; path: string }[];
/** The current session; tests change it to play the server's side. */
let me: Me;

function api(handlers: Record<string, () => Response> = {}) {
  fetchMock.mockImplementation((input, init = {}) => {
    const url = new URL(String(input), 'http://localhost');
    const method = init.method ?? 'GET';
    const path = url.pathname.replace('/api/v1', '');
    calls.push({ method, path });
    if (path === '/auth/me') return Promise.resolve(json(200, me));
    const handler = handlers[`${method} ${path}`];
    if (handler) return Promise.resolve(handler());
    if (path === '/auth/refresh' || path === '/auth/logout') return Promise.resolve(noContent());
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

beforeEach(() => {
  calls = [];
  me = { ...instructor, status: 'waiting' };
  fetchMock = vi.spyOn(globalThis, 'fetch');
});
afterEach(() => vi.restoreAllMocks());

describe('the waiting screen', () => {
  it('is the only thing a waiting account sees, with no navigation and no data asked for', async () => {
    api();
    renderAt('/students');
    expect(
      await screen.findByRole('heading', { name: 'حسابك في قايمة الانتظار' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'تحديث' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'تسجيل الخروج' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'الأقسام' })).not.toBeInTheDocument();
    expect(calls.some((c) => c.path === '/students')).toBe(false);
  });

  it('"تحديث" refreshes the session, and an activated account gets in at once', async () => {
    api({
      'POST /auth/refresh': () => {
        // The admin activated the account meanwhile: the new session says active.
        me = instructor;
        return noContent();
      },
      'GET /students': () => json(200, emptyPage<Student>()),
    });
    const router = renderAt('/students');
    await userEvent.setup().click(await screen.findByRole('button', { name: 'تحديث' }));

    expect(await screen.findByRole('heading', { name: 'الطلاب' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/students');
    const refresh = calls.findIndex((c) => c.method === 'POST' && c.path === '/auth/refresh');
    const lastMe = calls.map((c) => c.path).lastIndexOf('/auth/me');
    expect(refresh).toBeGreaterThan(-1);
    expect(lastMe).toBeGreaterThan(refresh);
  });

  it('stays when the account is still waiting after "تحديث"', async () => {
    api();
    renderAt('/');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'تحديث' }));
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'POST' && c.path === '/auth/refresh')).toBe(true),
    );
    expect(screen.getByRole('heading', { name: 'حسابك في قايمة الانتظار' })).toBeInTheDocument();
  });

  it('signs out from the waiting screen', async () => {
    api();
    const router = renderAt('/');
    await userEvent.setup().click(await screen.findByRole('button', { name: 'تسجيل الخروج' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(calls.some((c) => c.method === 'POST' && c.path === '/auth/logout')).toBe(true);
  });

  it('opens when an open screen gets 403 ACCOUNT_WAITING, with no toast', async () => {
    me = instructor;
    api({
      'GET /students': () => {
        // The admin moved the account to the waiting list while this screen was open.
        me = { ...instructor, status: 'waiting' };
        return problem(403, 'ACCOUNT_WAITING');
      },
    });
    renderAt('/students');
    expect(
      await screen.findByRole('heading', { name: 'حسابك في قايمة الانتظار' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('حسابك في قايمة الانتظار لحد ما الأدمن يفعله'),
    ).not.toBeInTheDocument();
  });
});
