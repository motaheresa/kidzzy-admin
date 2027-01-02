import type { INestApplication } from '@nestjs/common';
import { SystemRole, type AudienceUser, type Instructor, type Me, type Page } from '@kidzzy/shared';
import request from 'supertest';
import type { App } from 'supertest/types';
import { PrismaService } from '../src/modules/prisma/prisma.service';
import { createAcademy, createTestApp, createUser, readCookies, removeAcademy } from './helpers';

// SCRUM-89: an instructor on the waiting list signs in but reaches only GET /auth/me, cannot be
// given a group and receives no announcement. The admin moves instructors between active,
// waiting and inactive.

describe('Instructor waiting list (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let academyId: string;
  let adminToken: string;
  const password = 'correct-horse-1';
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const mail = (name: string) => `${name}-waiting-${stamp}@test.local`;

  const server = () => app.getHttpServer();
  const api = (path: string) => `/api/v1${path}`;
  const as = (token: string) => ({ Cookie: `access_token=${token}` });

  async function signIn(email: string) {
    const res = await request(server()).post(api('/auth/login')).send({ login: email, password });
    const cookies = readCookies(res.headers['set-cookie']);
    return {
      status: res.status,
      access: cookies.access_token?.value ?? '',
      refresh: cookies.refresh_token?.value ?? '',
    };
  }
  const refresh = (token: string) =>
    request(server()).post(api('/auth/refresh')).set('Cookie', `refresh_token=${token}`);
  const accessFrom = (res: { headers: Record<string, unknown> }) =>
    readCookies(res.headers['set-cookie'] as string[]).access_token.value;

  let count = 0;
  /** A new instructor through the API, with the status asked for. */
  async function newInstructor(status?: 'active' | 'waiting') {
    count += 1;
    const email = mail(`i${count}`);
    const res = await request(server())
      .post(api('/instructors'))
      .set(as(adminToken))
      .send({ name: `Instructor ${count}`, email, password, ...(status ? { status } : {}) })
      .expect(201);
    return { ...(res.body as Instructor), email };
  }
  const move = (id: string, action: 'waitlist' | 'reactivate' | 'deactivate') =>
    request(server())
      .post(api(`/instructors/${id}/${action}`))
      .set(as(adminToken));
  const createGroup = (instructorId: string) =>
    request(server())
      .post(api('/groups'))
      .set(as(adminToken))
      .send({
        name: `Group ${stamp} ${Math.random().toString(36).slice(2, 6)}`,
        level: 'Scratch 1',
        instructorId,
        startDate: '2026-11-01',
        schedule: [{ weekday: 4, startTime: '17:00', durationMin: 60 }],
      });
  const flags = (id: string) =>
    prisma.unscoped.user.findUniqueOrThrow({
      where: { id },
      select: { isActive: true, onWaitingList: true },
    });

  /** Every data route a waiting user tries: none answers anything but ACCOUNT_WAITING. */
  async function expectGated(token: string) {
    for (const path of ['/groups', '/students', '/sessions', '/me/evaluation-requests']) {
      const res = await request(server()).get(api(path)).set(as(token)).expect(403);
      expect(res.body).toMatchObject({ code: 'ACCOUNT_WAITING' });
    }
  }

  beforeAll(async () => {
    app = await createTestApp({ loginRateLimit: 1000 });
    prisma = app.get(PrismaService);
    academyId = await createAcademy(prisma, 'waiting-list');
    await createUser(prisma, academyId, {
      name: 'Admin',
      email: mail('admin'),
      password,
      role: SystemRole.Admin,
    });
    adminToken = (await signIn(mail('admin'))).access;
  });

  afterAll(async () => {
    await removeAcademy(prisma, academyId);
    await app.close();
  });

  describe('a waiting instructor', () => {
    it('signs in, sees status waiting, is refused every data route, and can sign out', async () => {
      const created = await newInstructor('waiting');
      expect(created.status).toBe('waiting');

      const session = await signIn(created.email);
      expect(session.status).toBe(200);
      const me = await request(server()).get(api('/auth/me')).set(as(session.access)).expect(200);
      expect((me.body as Me).status).toBe('waiting');
      await expectGated(session.access);

      // The refresh keeps the gate: a new token does not escape it.
      const refreshed = await refresh(session.refresh).expect(204);
      await expectGated(accessFrom(refreshed));

      await request(server())
        .post(api('/auth/logout'))
        .set('Cookie', `access_token=${session.access}`)
        .expect(204);
    });

    it('is active by default, and a new account cannot be created inactive', async () => {
      expect((await newInstructor()).status).toBe('active');
      await request(server())
        .post(api('/instructors'))
        .set(as(adminToken))
        .send({ name: 'X', email: mail('x'), password, status: 'inactive' })
        .expect(400);
    });
  });

  describe('moving to the waiting list', () => {
    it('ends every session of an active instructor with no groups, and gates the next login', async () => {
      const created = await newInstructor();
      const phone = await signIn(created.email);
      await request(server()).get(api('/groups')).set(as(phone.access)).expect(200);

      const res = await move(created.id, 'waitlist').expect(200);
      expect(res.body).toMatchObject({ id: created.id, status: 'waiting' });
      await refresh(phone.refresh).expect(401);

      const again = await signIn(created.email);
      expect(again.status).toBe(200);
      await expectGated(again.access);

      // Idempotent: the same answer and the same state.
      await move(created.id, 'waitlist').expect(200);
      expect(await flags(created.id)).toEqual({ isActive: true, onWaitingList: true });
    });

    it('is refused with 409 while the instructor teaches an active group, and changes nothing', async () => {
      const created = await newInstructor();
      await createGroup(created.id).expect(201);
      const session = await signIn(created.email);

      const res = await move(created.id, 'waitlist').expect(409);
      expect(res.body).toMatchObject({ code: 'INSTRUCTOR_HAS_GROUPS' });
      expect(await flags(created.id)).toEqual({ isActive: true, onWaitingList: false });
      await refresh(session.refresh).expect(204);
    });

    it('lets an inactive instructor sign in again, to the waiting screen only', async () => {
      const created = await newInstructor();
      await move(created.id, 'deactivate').expect(200);
      expect((await signIn(created.email)).status).toBe(401);

      await move(created.id, 'waitlist').expect(200);
      const session = await signIn(created.email);
      expect(session.status).toBe(200);
      await expectGated(session.access);
    });
  });

  describe('activating and deactivating', () => {
    it('reactivates a waiting instructor: the next refresh lifts the gate, and twice is the same', async () => {
      const created = await newInstructor('waiting');
      const session = await signIn(created.email);
      await expectGated(session.access);

      const res = await move(created.id, 'reactivate').expect(200);
      expect(res.body).toMatchObject({ status: 'active' });
      await move(created.id, 'reactivate').expect(200);
      expect(await flags(created.id)).toEqual({ isActive: true, onWaitingList: false });

      // Nothing was revoked: the session goes on, and its next token has no gate.
      const refreshed = await refresh(session.refresh).expect(204);
      const token = accessFrom(refreshed);
      await request(server()).get(api('/groups')).set(as(token)).expect(200);
      const me = await request(server()).get(api('/auth/me')).set(as(token)).expect(200);
      expect((me.body as Me).status).toBe('active');
    });

    it('deactivates a waiting instructor, clearing the waiting flag', async () => {
      const created = await newInstructor('waiting');
      const res = await move(created.id, 'deactivate').expect(200);
      expect(res.body).toMatchObject({ status: 'inactive' });
      expect(await flags(created.id)).toEqual({ isActive: false, onWaitingList: false });
      expect((await signIn(created.email)).status).toBe(401);
    });
  });

  describe('work given to a waiting instructor', () => {
    it('cannot be a new group, nor a group moved to them (422 INSTRUCTOR_NOT_ASSIGNABLE)', async () => {
      const waiting = await newInstructor('waiting');
      const res = await createGroup(waiting.id).expect(422);
      expect(res.body).toMatchObject({ code: 'INSTRUCTOR_NOT_ASSIGNABLE' });

      const active = await newInstructor();
      const group = (await createGroup(active.id).expect(201)).body as { id: string };
      const moved = await request(server())
        .patch(api(`/groups/${group.id}`))
        .set(as(adminToken))
        .send({ instructorId: waiting.id })
        .expect(422);
      expect(moved.body).toMatchObject({ code: 'INSTRUCTOR_NOT_ASSIGNABLE' });
    });

    it('receives no announcement to everyone or to the Instructor role, and cannot be chosen', async () => {
      const waiting = await newInstructor('waiting');
      const active = await newInstructor();
      const role = await prisma.unscoped.role.findUniqueOrThrow({
        where: { academyId_name: { academyId, name: SystemRole.Instructor } },
      });
      const send = (body: object) =>
        request(server())
          .post(api('/announcements'))
          .set(as(adminToken))
          .send({ title: 'Hi', body: 'Hello', ...body });

      await send({ audience: 'all' }).expect(201);
      await send({ audience: 'role', roleId: role.id }).expect(201);
      const received = (userId: string) =>
        prisma.unscoped.notification.count({ where: { userId, type: 'announcement' } });
      expect(await received(waiting.id)).toBe(0);
      expect(await received(active.id)).toBe(2);

      const chosen = await send({ audience: 'users', userIds: [waiting.id] }).expect(422);
      expect(chosen.body).toMatchObject({ code: 'VALIDATION_FAILED' });

      const picker = await request(server())
        .get(api('/announcements/audience/users?pageSize=100'))
        .set(as(adminToken))
        .expect(200);
      const offered = (picker.body as Page<AudienceUser>).data.map((user) => user.id);
      expect(offered).toContain(active.id);
      expect(offered).not.toContain(waiting.id);
    });
  });

  describe('the migration', () => {
    it('adds a NOT NULL column defaulting to false, so existing users keep their status', async () => {
      const [column] = await prisma.unscoped.$queryRaw<
        { is_nullable: string; column_default: string }[]
      >`
        SELECT is_nullable, column_default FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'users'
          AND column_name = 'on_waiting_list'`;
      expect(column).toEqual({ is_nullable: 'NO', column_default: 'false' });

      // A row written without the column, as every row before the migration was.
      const before = await createUser(prisma, academyId, {
        name: 'Old inactive',
        email: mail('old'),
        password,
        role: SystemRole.Instructor,
        isActive: false,
      });
      const res = await request(server())
        .get(api(`/instructors/${before}`))
        .set(as(adminToken))
        .expect(200);
      expect((res.body as Instructor).status).toBe('inactive');
    });
  });
});
