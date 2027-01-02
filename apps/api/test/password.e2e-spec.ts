import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SystemRole } from '@kidzzy/shared';
import request from 'supertest';
import type { App } from 'supertest/types';
import { PrismaService } from '../src/modules/prisma/prisma.service';
import {
  createAcademy,
  createTestApp,
  createUser,
  readCookies,
  removeAcademy,
  signTestJwt,
} from './helpers';

// Passwords are the admin's (SCRUM-88, ADR-0018): the admin sets an instructor's password on
// create and on reset, and the instructor signs in with it. Only the admin changes their own
// password (account.change_password:own); an instructor gets 403.

describe('Admin-managed passwords and password change (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let academyId: string;
  let adminId: string;
  let adminToken: string;
  const password = 'correct-horse-1';
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const mail = (name: string) => `${name}-${stamp}@test.local`;

  const server = () => app.getHttpServer();
  const api = (path: string) => `/api/v1${path}`;
  const as = (token: string) => ({ Cookie: `access_token=${token}` });

  async function signIn(login: string, pass: string) {
    const res = await request(server()).post(api('/auth/login')).send({ login, password: pass });
    const cookies = readCookies(res.headers['set-cookie']);
    return {
      status: res.status,
      body: res.body as Record<string, unknown>,
      access: cookies.access_token?.value ?? '',
      refresh: cookies.refresh_token?.value ?? '',
    };
  }
  const refresh = (token: string) =>
    request(server()).post(api('/auth/refresh')).set('Cookie', `refresh_token=${token}`);
  const reset = (id: string, newPassword: string, token = adminToken) =>
    request(server())
      .post(api(`/instructors/${id}/reset-password`))
      .set(as(token))
      .send({ password: newPassword });
  const change = (token: string, currentPassword: string, newPassword: string) =>
    request(server())
      .post(api('/auth/change-password'))
      .set(as(token))
      .send({ currentPassword, newPassword });

  async function newUser(name: string, role: SystemRole) {
    const email = mail(name);
    const id = await createUser(prisma, academyId, { name, email, password, role });
    return { id, email };
  }
  const newInstructor = (name: string) => newUser(name, SystemRole.Instructor);
  const newAdmin = (name: string) => newUser(name, SystemRole.Admin);

  beforeAll(async () => {
    app = await createTestApp({ loginRateLimit: 1000, passwordRateLimit: 1000 });
    prisma = app.get(PrismaService);
    academyId = await createAcademy(prisma, 'password');
    adminId = await createUser(prisma, academyId, {
      name: 'Admin',
      email: mail('admin'),
      password,
      role: SystemRole.Admin,
    });
    adminToken = (await signIn(mail('admin'), password)).access;
  });

  afterAll(async () => {
    await removeAcademy(prisma, academyId);
    await app.close();
  });

  describe('reset by the admin', () => {
    it('sets the password, ends every session, and the instructor reaches data at once', async () => {
      const { id, email } = await newInstructor('reset');
      const phone = await signIn(email, password);
      const laptop = await signIn(email, password);

      await reset(id, 'set-by-admin-1').expect(204);

      // Every session ends: no refresh works, and the old password stops working.
      await refresh(phone.refresh).expect(401);
      await refresh(laptop.refresh).expect(401);
      expect((await signIn(email, password)).status).toBe(401);

      // The new password works and nothing has to be changed first.
      const fresh = await signIn(email, 'set-by-admin-1');
      expect(fresh.status).toBe(200);
      expect(fresh.body).not.toHaveProperty('mustChangePassword');
      await request(server()).get(api('/groups')).set(as(fresh.access)).expect(200);
      await request(server()).get(api('/students')).set(as(fresh.access)).expect(200);
    });

    it('answers 404 for an admin, 400 for a short password or the old field, 403 for an instructor', async () => {
      await reset(adminId, 'set-by-admin-1').expect(404);
      await reset(adminId, 'short').expect(400);
      const { id, email } = await newInstructor('not-allowed');
      await request(server())
        .post(api(`/instructors/${id}/reset-password`))
        .set(as(adminToken))
        .send({ temporaryPassword: 'set-by-admin-1' })
        .expect(400);
      const instructor = await signIn(email, password);
      const res = await reset(id, 'set-by-admin-1', instructor.access).expect(403);
      expect(res.body).toMatchObject({ code: 'FORBIDDEN' });
    });
  });

  describe('change by the user', () => {
    it('refuses an instructor with 403 and leaves the password as it was', async () => {
      const { email } = await newInstructor('refused-instructor');
      const session = await signIn(email, password);

      const res = await change(session.access, password, 'my-own-pass-1').expect(403);
      expect(res.body).toMatchObject({ code: 'FORBIDDEN' });
      expect((await signIn(email, password)).status).toBe(200);
      expect((await signIn(email, 'my-own-pass-1')).status).toBe(401);
      await refresh(session.refresh).expect(204);
    });

    it('lets the admin replace their password, keeping this device and ending the others', async () => {
      const { email } = await newAdmin('changer');
      const thisDevice = await signIn(email, password);
      const otherDevice = await signIn(email, password);

      const res = await change(thisDevice.access, password, 'my-own-pass-1').expect(204);
      const cookies = readCookies(res.headers['set-cookie']);
      expect(cookies.access_token.value).toBeTruthy();
      expect(cookies.refresh_token.value).toBeTruthy();

      // This device goes on with the new cookies.
      await request(server()).get(api('/auth/me')).set(as(cookies.access_token.value)).expect(200);
      await request(server()).get(api('/students')).set(as(cookies.access_token.value)).expect(200);
      await refresh(cookies.refresh_token.value).expect(204);

      // Every older session ends, on this device too: its new session replaced it.
      await refresh(otherDevice.refresh).expect(401);
      await refresh(thisDevice.refresh).expect(401);

      expect((await signIn(email, password)).status).toBe(401);
      expect((await signIn(email, 'my-own-pass-1')).status).toBe(200);
    });

    it('refuses a wrong current password (422) and the same password (422), changing nothing', async () => {
      const { email } = await newAdmin('refused');
      const session = await signIn(email, password);

      const wrong = await change(session.access, 'not-my-password', 'new-pass-123').expect(422);
      expect(wrong.body).toMatchObject({ status: 422, code: 'CURRENT_PASSWORD_INCORRECT' });
      const same = await change(session.access, password, password).expect(422);
      expect(same.body).toMatchObject({ status: 422, code: 'PASSWORD_UNCHANGED' });

      expect((await signIn(email, password)).status).toBe(200);
      await refresh(session.refresh).expect(204);
    });

    it.each([
      ['a short new password', { currentPassword: password, newPassword: 'short' }],
      ['no current password', { newPassword: 'new-pass-123' }],
      ['an unknown field', { currentPassword: password, newPassword: 'new-pass-123', x: 1 }],
    ])('refuses %s (400)', async (_label, body) => {
      const { email } = await newAdmin(`bad-${Math.random().toString(36).slice(2, 6)}`);
      const session = await signIn(email, password);
      await request(server())
        .post(api('/auth/change-password'))
        .set(as(session.access))
        .send(body)
        .expect(400);
    });

    it('refuses a caller who is not signed in (401)', async () => {
      await request(server())
        .post(api('/auth/change-password'))
        .send({ currentPassword: password, newPassword: 'new-pass-123' })
        .expect(401);
    });
  });

  describe('rate limit', () => {
    it('allows 5 attempts a minute per user, then 429, without touching the login limit', async () => {
      const limited = await createTestApp({ loginRateLimit: 1000, passwordRateLimit: 5 });
      try {
        const { email } = await newAdmin('throttled');
        const login = await request(limited.getHttpServer())
          .post(api('/auth/login'))
          .send({ login: email, password })
          .expect(200);
        const token = readCookies(login.headers['set-cookie']).access_token.value;
        const attempt = () =>
          request(limited.getHttpServer())
            .post(api('/auth/change-password'))
            .set(as(token))
            .send({ currentPassword: 'wrong-password', newPassword: 'new-pass-123' });

        for (let i = 0; i < 5; i++) await attempt().expect(422);
        const blocked = await attempt().expect(429);
        expect(blocked.body).toMatchObject({ code: 'RATE_LIMITED' });

        // The login throttler is separate: logging in still works.
        await request(limited.getHttpServer())
          .post(api('/auth/login'))
          .send({ login: email, password })
          .expect(200);
      } finally {
        await limited.close();
      }
    });
  });

  describe('the migration', () => {
    const migrationSql = () => {
      const dir = join(__dirname, '..', 'prisma', 'migrations');
      const folder = readdirSync(dir).find((name) => name.endsWith('_admin_managed_passwords'));
      if (!folder) throw new Error('migration not found');
      return readFileSync(join(dir, folder, 'migration.sql'), 'utf8');
    };

    it('drops users.must_change_password', async () => {
      const columns = await prisma.unscoped.$queryRaw<{ column_name: string }[]>`
        SELECT column_name FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'users'`;
      expect(columns.map((row) => row.column_name)).not.toContain('must_change_password');
    });

    it('lets a user flagged before the deploy in: a token saying mustChangePassword still works', async () => {
      const { id, email } = await newInstructor('flagged');
      // The column is gone, so the flag can only live on in a token issued before the deploy:
      // the same claims as a real login, plus mustChangePassword true.
      const perms = (await signIn(email, password)).body.permissions as string[];
      const old = signTestJwt(
        {
          sub: id,
          aid: academyId,
          sid: randomUUID(),
          perms,
          mustChangePassword: true,
          pendingEvaluation: false,
          waitingList: false,
          exp: Math.floor(Date.now() / 1000) + 60,
        },
        app.get(ConfigService).getOrThrow<string>('JWT_ACCESS_SECRET'),
      );
      await request(server()).get(api('/groups')).set(as(old)).expect(200);
      await request(server()).get(api('/auth/me')).set(as(old)).expect(200);
    });

    it('grants account.change_password:own to the Admin role only; twice changes nothing', async () => {
      const where = {
        role: { academyId },
        permission: { key: 'account.change_password:own' },
      };
      await prisma.unscoped.rolePermission.deleteMany({ where });

      const sql = migrationSql();
      const statements = sql
        .slice(sql.indexOf('-- The permission to change one'))
        .split('\n')
        .filter((line) => !line.trim().startsWith('--'))
        .join('\n')
        .split(';')
        .map((statement) => statement.trim())
        .filter(Boolean);
      expect(statements).toHaveLength(2);
      for (let run = 0; run < 2; run += 1) {
        for (const statement of statements) await prisma.unscoped.$executeRawUnsafe(statement);
      }

      const granted = await prisma.unscoped.rolePermission.findMany({
        where,
        select: { role: { select: { name: true } } },
      });
      expect(granted.map((row) => row.role.name)).toEqual([SystemRole.Admin]);
    });
  });
});
