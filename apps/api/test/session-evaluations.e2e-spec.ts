import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import {
  SystemRole,
  type Group,
  type IntegrationKeyCreated,
  type Page,
  type Session,
  type SessionEvaluation,
  type SessionEvaluationSummary,
} from '@kidzzy/shared';
import request from 'supertest';
import type { App } from 'supertest/types';
import { PrismaService } from '../src/modules/prisma/prisma.service';
import {
  createAcademy,
  createTestApp,
  createUser,
  postHeldWith,
  readCookies,
  removeAcademy,
} from './helpers';

// SCRUM-90: the nightly task sends session evaluations with an integration key; each one is
// matched to the newest Held session with its meet code that started at or before the recording.
// Nothing is shown to an instructor and nobody is notified here (SCRUM-91).

const NOW = new Date('2027-01-10T20:00:00.000Z');
const CODE = 'abc-defg-hij';
const link = (code: string) => `https://meet.google.com/${code}`;

interface Academy {
  academyId: string;
  admin: string;
  ana: string;
  anaId: string;
  omarId: string;
  key: string;
}

describe('Session evaluations (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const academies: string[] = [];
  const password = 'correct-horse-1';
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const mail = (name: string, label: string) => `${name}-${label}-${stamp}@test.local`;

  const server = () => app.getHttpServer();
  const api = (path: string) => `/api/v1${path}`;
  const as = (token: string) => ({ Cookie: `access_token=${token}` });

  async function signIn(email: string): Promise<string> {
    const res = await request(server())
      .post(api('/auth/login'))
      .send({ login: email, password })
      .expect(200);
    return readCookies(res.headers['set-cookie']).access_token.value;
  }

  /** An academy with its admin, two instructors (ana, omar) and an integration key. */
  async function setup(label: string): Promise<Academy> {
    const academyId = await createAcademy(prisma, `evaluations-${label}`);
    academies.push(academyId);
    const user = (name: string, role: SystemRole) =>
      createUser(prisma, academyId, { name, email: mail(name, label), password, role });
    await user('admin', SystemRole.Admin);
    const anaId = await user('ana', SystemRole.Instructor);
    const omarId = await user('omar', SystemRole.Instructor);
    const admin = await signIn(mail('admin', label));
    const created = await request(server())
      .post(api('/integration-keys'))
      .set(as(admin))
      .send({ name: 'Nightly' })
      .expect(201);
    return {
      academyId,
      admin,
      ana: await signIn(mail('ana', label)),
      anaId,
      omarId,
      key: (created.body as IntegrationKeyCreated).key,
    };
  }

  let groupCount = 0;
  async function group(a: Academy, instructorId = a.anaId): Promise<Group> {
    groupCount += 1;
    const res = await request(server())
      .post(api('/groups'))
      .set(as(a.admin))
      .send({
        name: `Evaluations ${stamp} ${groupCount}`,
        level: 'Scratch 1',
        instructorId,
        startDate: '2026-12-01',
        schedule: [{ weekday: 0, startTime: '17:00', durationMin: 60 }],
      })
      .expect(201);
    return res.body as Group;
  }

  /** A session of the group moved to `at`, so a test controls the starts. */
  async function sessionAt(groupId: string, at: string, index = 0) {
    const sessions = await prisma.unscoped.session.findMany({
      where: { groupId },
      orderBy: [{ scheduledAt: 'asc' }, { id: 'asc' }],
    });
    const session = sessions[index];
    if (!session) throw new Error('expected a generated session');
    return prisma.unscoped.session.update({
      where: { id: session.id },
      data: { scheduledAt: new Date(at) },
    });
  }

  const hold = (a: Academy, id: string, meetLink: string | undefined, token = a.admin) =>
    postHeldWith(server(), prisma, id, token, () => ({
      topic: 'Loops',
      attendance: [],
      meetLink,
    }));

  const send = (key: string | undefined, body: object) => {
    const req = request(server()).post(api('/integrations/session-evaluations'));
    if (key !== undefined) void req.set('Authorization', `Bearer ${key}`);
    return req.send(body);
  };

  const intake = (over: object = {}) => ({
    meetCode: CODE,
    recordedAt: '2027-01-10T17:05:00+02:00',
    score: 82,
    band: 'good',
    criteria: [
      { name: 'Clarity', weight: 40, score: 8 },
      { name: 'Engagement', weight: 60, score: 9 },
    ],
    adminReport: '# Admin\n\n| a | b |\n|---|---|\n| 1 | 2 |',
    instructorReport: 'Good **work**.',
    recordingUrl: 'https://drive.google.com/file/d/abc',
    ...over,
  });

  const evaluationOf = async (a: Academy, id: string) =>
    (
      await request(server())
        .get(api(`/session-evaluations/${id}`))
        .set(as(a.admin))
        .expect(200)
    ).body as SessionEvaluation;

  beforeAll(async () => {
    app = await createTestApp({ loginRateLimit: 1000, now: () => NOW });
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    for (const academyId of academies) await removeAcademy(prisma, academyId);
    await app.close();
  });

  describe('the Meet link on Held', () => {
    it('is required for an instructor and must be a Meet link; only the code is stored', async () => {
      const a = await setup('held');
      const g = await group(a);
      const session = await sessionAt(g.id, '2027-01-10T15:00:00.000Z');

      const missing = await hold(a, session.id, undefined, a.ana).expect(422);
      expect(missing.body).toMatchObject({ code: 'VALIDATION_FAILED' });
      expect((missing.body as { errors: { field: string }[] }).errors[0].field).toBe('meetLink');
      await hold(a, session.id, 'https://zoom.us/j/123', a.ana).expect(422);
      expect(
        (await prisma.unscoped.session.findUniqueOrThrow({ where: { id: session.id } })).status,
      ).toBe('scheduled');

      const res = await hold(a, session.id, `${link('ABC-DEFG-HIJ')}?authuser=1`, a.ana).expect(
        200,
      );
      expect((res.body as Session).meetCode).toBe(CODE);
    });

    it('may be left out by the admin, set by PATCH, and is cleared by an undo', async () => {
      const a = await setup('held-admin');
      const g = await group(a);
      const session = await sessionAt(g.id, '2027-01-10T15:00:00.000Z');

      const held = await hold(a, session.id, undefined).expect(200);
      expect((held.body as Session).meetCode).toBeNull();

      const patched = await request(server())
        .patch(api(`/sessions/${session.id}`))
        .set(as(a.admin))
        .send({ meetLink: link('xyz-wxyz-xyz') })
        .expect(200);
      expect((patched.body as Session).meetCode).toBe('xyz-wxyz-xyz');
      await request(server())
        .patch(api(`/sessions/${session.id}`))
        .set(as(a.admin))
        .send({ meetLink: 'https://meet.google.com/not-a-code' })
        .expect(422);

      const undone = await request(server())
        .post(api(`/sessions/${session.id}/undo-held`))
        .set(as(a.admin))
        .expect(200);
      expect((undone.body as Session).meetCode).toBeNull();
    });
  });

  describe('the intake', () => {
    it('refuses no key, a malformed header, a wrong key and a revoked key with 401', async () => {
      const a = await setup('auth');
      await send(undefined, intake()).expect(401);
      await send('not a key', intake()).expect(401);
      await send(`${a.key}x`, intake()).expect(401);

      const keys = (
        await request(server()).get(api('/integration-keys')).set(as(a.admin)).expect(200)
      ).body as { data: { id: string }[] };
      await request(server())
        .post(api(`/integration-keys/${keys.data[0].id}/revoke`))
        .set(as(a.admin))
        .expect(200);
      await send(a.key, intake()).expect(401);
    });

    it('creates (201), returns the same row for the same recording (200), and touches the key', async () => {
      const a = await setup('create');
      const first = await send(a.key, intake()).expect(201);
      const again = await send(a.key, intake({ score: 10, adminReport: 'changed' })).expect(200);
      expect(again.body).toEqual(first.body);
      expect((again.body as SessionEvaluation).score).toBe(82);
      expect(
        await prisma.unscoped.sessionEvaluation.count({ where: { academyId: a.academyId } }),
      ).toBe(1);

      const stored = await prisma.unscoped.integrationKey.findFirstOrThrow({
        where: { academyId: a.academyId },
      });
      expect(stored.lastUsedAt).toEqual(NOW);
      expect(stored.keyHash).not.toContain(a.key);
    });

    it('lets a key reach nothing else', async () => {
      const a = await setup('only-intake');
      for (const path of ['/groups', '/auth/me', '/session-evaluations', '/integration-keys']) {
        await request(server()).get(api(path)).set('Authorization', `Bearer ${a.key}`).expect(401);
      }
    });

    it.each([
      ['a score above 100', { score: 101 }],
      [
        '21 criteria',
        { criteria: Array.from({ length: 21 }, () => ({ name: 'x', weight: 5, score: 5 })) },
      ],
      ['a criterion score above 10', { criteria: [{ name: 'x', weight: 5, score: 11 }] }],
      ['a too long admin report', { adminReport: 'a'.repeat(100_001) }],
      ['an http recording link', { recordingUrl: 'http://drive.google.com/x' }],
      ['a time without an offset', { recordedAt: '2027-01-10T17:05:00' }],
      ['a bad band', { band: 'great' }],
      ['a bad code', { meetCode: 'abc-def-ghi' }],
    ])('refuses %s with 400', async (_label, over) => {
      const a = await setup(`invalid-${Math.random().toString(36).slice(2, 6)}`);
      await send(a.key, intake(over)).expect(400);
    });

    it('never links another academy’s session, and never shows this one’s evaluations there', async () => {
      const mine = await setup('tenant');
      const other = await setup('tenant-other');
      const g = await group(mine);
      const session = await sessionAt(g.id, '2027-01-10T15:00:00.000Z');
      await hold(mine, session.id, link(CODE)).expect(200);

      const theirs = (await send(other.key, intake()).expect(201)).body as SessionEvaluation;
      expect(theirs.session).toBeNull();
      const listed = (
        await request(server()).get(api('/session-evaluations')).set(as(mine.admin)).expect(200)
      ).body as Page<SessionEvaluationSummary>;
      expect(listed.data).toEqual([]);
      await request(server())
        .get(api(`/session-evaluations/${theirs.id}`))
        .set(as(mine.admin))
        .expect(404);
    });

    it('answers 429 after 60 requests a minute from one key', async () => {
      const a = await setup('throttle');
      const statuses: number[] = [];
      for (let i = 0; i < 61; i += 1) {
        statuses.push(
          (
            await send(
              a.key,
              intake({ recordedAt: `2027-01-10T17:${String(i % 60).padStart(2, '0')}:00Z` }),
            )
          ).status,
        );
      }
      expect(statuses.slice(0, 60).every((s) => s === 201 || s === 200)).toBe(true);
      expect(statuses[60]).toBe(429);
    });
  });

  describe('matching', () => {
    it('links to the newest Held session of the code that started at or before the recording', async () => {
      const a = await setup('match');
      const g = await group(a);
      const older = await sessionAt(g.id, '2027-01-03T15:00:00.000Z', 0);
      const newer = await sessionAt(g.id, '2027-01-10T15:00:00.000Z', 1);
      const later = await sessionAt(g.id, '2027-01-10T19:00:00.000Z', 2);
      for (const s of [older, newer, later]) await hold(a, s.id, link(CODE)).expect(200);

      // Recorded at 15:05 UTC: the 19:00 one started after it and is skipped.
      const res = await send(a.key, intake({ recordedAt: '2027-01-10T15:05:00Z' })).expect(201);
      const evaluation = res.body as SessionEvaluation;
      expect(evaluation.session?.id).toBe(newer.id);
      expect(evaluation.instructor?.id).toBe(a.anaId);
      expect(evaluation.linkedManually).toBe(false);
    });

    it('links a recording started 5 minutes early to that session, not to last week’s', async () => {
      const a = await setup('early');
      const g = await group(a);
      const lastWeek = await sessionAt(g.id, '2027-01-03T15:00:00.000Z', 0);
      const today = await sessionAt(g.id, '2027-01-10T15:00:00.000Z', 1);
      for (const s of [lastWeek, today]) await hold(a, s.id, link(CODE)).expect(200);

      // The recording began at 14:55, five minutes before the scheduled 15:00 (grace 30 minutes).
      const res = await send(a.key, intake({ recordedAt: '2027-01-10T14:55:00Z' })).expect(201);
      expect((res.body as SessionEvaluation).session?.id).toBe(today.id);
    });

    it('does not stretch the grace: a recording 31 minutes early is not that session’s', async () => {
      const a = await setup('too-early');
      const g = await group(a);
      const lastWeek = await sessionAt(g.id, '2027-01-03T15:00:00.000Z', 0);
      const today = await sessionAt(g.id, '2027-01-10T15:00:00.000Z', 1);
      for (const s of [lastWeek, today]) await hold(a, s.id, link(CODE)).expect(200);

      const res = await send(a.key, intake({ recordedAt: '2027-01-10T14:29:00Z' })).expect(201);
      expect((res.body as SessionEvaluation).session?.id).toBe(lastWeek.id);
    });

    it('moves a recording 10 minutes early from last week’s session when today’s is marked Held', async () => {
      const a = await setup('early-relink');
      const g = await group(a);
      const lastWeek = await sessionAt(g.id, '2027-01-03T15:00:00.000Z', 0);
      const today = await sessionAt(g.id, '2027-01-10T15:00:00.000Z', 1);
      await hold(a, lastWeek.id, link(CODE)).expect(200);

      // Today's session is not Held yet, so the recording goes to last week's for now.
      const evaluation = (
        await send(a.key, intake({ recordedAt: '2027-01-10T14:50:00Z' })).expect(201)
      ).body as SessionEvaluation;
      expect(evaluation.session?.id).toBe(lastWeek.id);

      await hold(a, today.id, link(CODE)).expect(200);
      const moved = await evaluationOf(a, evaluation.id);
      expect(moved.session?.id).toBe(today.id);
      expect(moved.linkedManually).toBe(false);
    });

    it('is unlinked with no Held session, and links when one is marked Held later', async () => {
      const a = await setup('later');
      const g = await group(a);
      const session = await sessionAt(g.id, '2027-01-10T15:00:00.000Z');
      const res = await send(a.key, intake({ recordedAt: '2027-01-10T15:30:00Z' })).expect(201);
      expect((res.body as SessionEvaluation).session).toBeNull();

      await hold(a, session.id, link(CODE)).expect(200);
      expect((await evaluationOf(a, (res.body as SessionEvaluation).id)).session?.id).toBe(
        session.id,
      );
    });

    it('moves an evaluation linked to last week’s session when today’s is marked Held, never a manual one', async () => {
      const a = await setup('reuse');
      const g = await group(a);
      const lastWeek = await sessionAt(g.id, '2027-01-03T15:00:00.000Z', 0);
      const today = await sessionAt(g.id, '2027-01-10T15:00:00.000Z', 1);
      await hold(a, lastWeek.id, link(CODE)).expect(200);

      const auto = (await send(a.key, intake({ recordedAt: '2027-01-10T15:10:00Z' })).expect(201))
        .body as SessionEvaluation;
      const manual = (await send(a.key, intake({ recordedAt: '2027-01-10T15:20:00Z' })).expect(201))
        .body as SessionEvaluation;
      expect(auto.session?.id).toBe(lastWeek.id);
      await request(server())
        .post(api(`/session-evaluations/${manual.id}/link`))
        .set(as(a.admin))
        .send({ sessionId: lastWeek.id })
        .expect(200);

      await hold(a, today.id, link(CODE)).expect(200);
      expect((await evaluationOf(a, auto.id)).session?.id).toBe(today.id);
      const kept = await evaluationOf(a, manual.id);
      expect(kept.session?.id).toBe(lastWeek.id);
      expect(kept.linkedManually).toBe(true);
    });

    it('takes the instructor on the session, not the group’s current one', async () => {
      const a = await setup('instructor');
      const g = await group(a);
      const session = await sessionAt(g.id, '2027-01-10T15:00:00.000Z');
      await hold(a, session.id, link(CODE)).expect(200);
      await request(server())
        .patch(api(`/groups/${g.id}`))
        .set(as(a.admin))
        .send({ instructorId: a.omarId })
        .expect(200);

      const res = await send(a.key, intake()).expect(201);
      expect((res.body as SessionEvaluation).instructor?.id).toBe(a.anaId);
    });

    it('lets the admin relink by hand, to a Held session only, with an audit row', async () => {
      const a = await setup('relink');
      const g = await group(a);
      const held = await sessionAt(g.id, '2027-01-10T15:00:00.000Z', 0);
      const scheduled = await sessionAt(g.id, '2027-01-10T18:00:00.000Z', 1);
      await hold(a, held.id, undefined).expect(200);
      const evaluation = (await send(a.key, intake()).expect(201)).body as SessionEvaluation;
      expect(evaluation.session).toBeNull();

      await request(server())
        .post(api(`/session-evaluations/${evaluation.id}/link`))
        .set(as(a.admin))
        .send({ sessionId: scheduled.id })
        .expect(409);
      const linked = await request(server())
        .post(api(`/session-evaluations/${evaluation.id}/link`))
        .set(as(a.admin))
        .send({ sessionId: held.id })
        .expect(200);
      expect(linked.body).toMatchObject({ session: { id: held.id }, linkedManually: true });

      const [entry] = await prisma.unscoped.auditLog.findMany({
        where: { academyId: a.academyId, action: 'session_evaluation.linked' },
      });
      expect(entry).toMatchObject({
        entityId: evaluation.id,
        before: { sessionId: null, instructorId: null },
        after: { sessionId: held.id, instructorId: a.anaId },
      });
    });

    it('unlinks a session’s evaluations when it is undone', async () => {
      const a = await setup('undo');
      const g = await group(a);
      const session = await sessionAt(g.id, '2027-01-10T15:00:00.000Z');
      await hold(a, session.id, link(CODE)).expect(200);
      const evaluation = (await send(a.key, intake()).expect(201)).body as SessionEvaluation;
      expect(evaluation.session?.id).toBe(session.id);

      await request(server())
        .post(api(`/sessions/${session.id}/undo-held`))
        .set(as(a.admin))
        .expect(200);
      const after = await evaluationOf(a, evaluation.id);
      expect(after.session).toBeNull();
      expect(after.instructor).toBeNull();
    });

    it('creates no notification, by the intake or by linking', async () => {
      const a = await setup('quiet');
      const g = await group(a);
      const session = await sessionAt(g.id, '2027-01-10T15:00:00.000Z');
      const before = await prisma.unscoped.notification.count({
        where: { academyId: a.academyId },
      });
      await send(a.key, intake()).expect(201);
      await hold(a, session.id, link(CODE)).expect(200);
      const reports = await prisma.unscoped.notification.count({
        where: { academyId: a.academyId, type: 'session_report' },
      });
      // The Held mark sends its own session report to the admin (SCRUM-43); nothing else is sent.
      expect(await prisma.unscoped.notification.count({ where: { academyId: a.academyId } })).toBe(
        before + reports,
      );
    });
  });

  describe('the admin list', () => {
    it('filters by linked, band, instructor, group and period', async () => {
      const a = await setup('list');
      const g = await group(a);
      const session = await sessionAt(g.id, '2027-01-10T15:00:00.000Z');
      await hold(a, session.id, link(CODE)).expect(200);
      await send(a.key, intake({ recordedAt: '2027-01-10T15:30:00Z' })).expect(201);
      await send(a.key, intake({ meetCode: 'zzz-zzzz-zzz', band: 'needs_review' })).expect(201);

      const list = async (query: string) =>
        (
          (
            await request(server())
              .get(api(`/session-evaluations${query}`))
              .set(as(a.admin))
              .expect(200)
          ).body as Page<SessionEvaluationSummary>
        ).data.map((e) => e.meetCode);
      expect(await list('')).toHaveLength(2);
      expect(await list('?linked=true')).toEqual([CODE]);
      expect(await list('?linked=false')).toEqual(['zzz-zzzz-zzz']);
      expect(await list('?band=needs_review')).toEqual(['zzz-zzzz-zzz']);
      expect(await list(`?instructorId=${a.anaId}`)).toEqual([CODE]);
      expect(await list(`?groupId=${g.id}`)).toEqual([CODE]);
      expect(await list(`?sessionId=${session.id}`)).toEqual([CODE]);
      expect(await list('?from=2027-01-10&to=2027-01-10')).toHaveLength(2);
      expect(await list('?from=2027-01-11')).toEqual([]);
    });
  });

  describe('permissions', () => {
    it('refuses an instructor every session-evaluations and integration-keys route', async () => {
      const a = await setup('instructor-403');
      const evaluation = (await send(a.key, intake()).expect(201)).body as SessionEvaluation;
      const routes: [string, string][] = [
        ['get', '/session-evaluations'],
        ['get', `/session-evaluations/${evaluation.id}`],
        ['post', `/session-evaluations/${evaluation.id}/link`],
        ['get', '/integration-keys'],
        ['post', '/integration-keys'],
        ['post', `/integration-keys/${evaluation.id}/revoke`],
      ];
      for (const [method, path] of routes) {
        const res = await (
          method === 'get'
            ? request(server()).get(api(path))
            : request(server()).post(api(path)).send({ sessionId: evaluation.id, name: 'x' })
        ).set(as(a.ana));
        expect(res.status).toBe(403);
      }
    });
  });

  describe('the migration', () => {
    const permissionSql = () => {
      const dir = join(__dirname, '..', 'prisma', 'migrations');
      const folder = readdirSync(dir).find((name) => name.endsWith('_session_evaluations'));
      if (!folder) throw new Error('migration not found');
      const sql = readFileSync(join(dir, folder, 'migration.sql'), 'utf8');
      return sql.slice(sql.indexOf('-- The permissions of session evaluations'));
    };

    it('grants the keys to the right roles; twice changes nothing', async () => {
      const a = await setup('migration');
      const where = {
        role: { academyId: a.academyId },
        permission: {
          key: {
            in: [
              'session_evaluations.read:any',
              'session_evaluations.read:own',
              'session_evaluations.manage:any',
              'integrations.manage:any',
            ],
          },
        },
      };
      await prisma.unscoped.rolePermission.deleteMany({ where });
      const statements = permissionSql()
        .split('\n')
        .filter((line) => !line.trim().startsWith('--'))
        .join('\n')
        .split(';')
        .map((statement) => statement.trim())
        .filter(Boolean);
      expect(statements).toHaveLength(3);
      for (let run = 0; run < 2; run += 1) {
        for (const statement of statements) await prisma.unscoped.$executeRawUnsafe(statement);
      }
      const granted = await prisma.unscoped.rolePermission.findMany({
        where,
        select: { role: { select: { name: true } }, permission: { select: { key: true } } },
      });
      expect(granted.map((row) => `${row.role.name} ${row.permission.key}`).sort()).toEqual([
        'Admin integrations.manage:any',
        'Admin session_evaluations.manage:any',
        'Admin session_evaluations.read:any',
        'Instructor session_evaluations.read:own',
      ]);
    });

    it('leaves existing sessions with no meet code', async () => {
      const a = await setup('existing');
      const g = await group(a);
      const session = await prisma.unscoped.session.findFirstOrThrow({ where: { groupId: g.id } });
      expect(session.meetCode).toBeNull();
    });
  });
});
