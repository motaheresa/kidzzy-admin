import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { SystemRole, type IntegrationKey, type IntegrationKeyCreated } from '@kidzzy/shared';
import request from 'supertest';
import type { App } from 'supertest/types';
import { PrismaService } from '../src/modules/prisma/prisma.service';
import { createAcademy, createTestApp, createUser, readCookies, removeAcademy } from './helpers';

// SCRUM-90: the admin's integration keys. The key is shown once; only its SHA-256 is stored.

describe('Integration keys (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let academyId: string;
  let otherAcademyId: string;
  let admin: string;
  let otherAdmin: string;
  let instructor: string;
  const password = 'correct-horse-1';
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const mail = (name: string) => `${name}-keys-${stamp}@test.local`;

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

  const list = async (token = admin) =>
    (
      (await request(server()).get(api('/integration-keys')).set(as(token)).expect(200)).body as {
        data: IntegrationKey[];
      }
    ).data;

  beforeAll(async () => {
    app = await createTestApp({ loginRateLimit: 1000 });
    prisma = app.get(PrismaService);
    academyId = await createAcademy(prisma, 'keys');
    otherAcademyId = await createAcademy(prisma, 'keys-other');
    await createUser(prisma, academyId, {
      name: 'Admin',
      email: mail('admin'),
      password,
      role: SystemRole.Admin,
    });
    await createUser(prisma, otherAcademyId, {
      name: 'Other',
      email: mail('other'),
      password,
      role: SystemRole.Admin,
    });
    await createUser(prisma, academyId, {
      name: 'Ana',
      email: mail('ana'),
      password,
      role: SystemRole.Instructor,
    });
    admin = await signIn(mail('admin'));
    otherAdmin = await signIn(mail('other'));
    instructor = await signIn(mail('ana'));
  });

  afterAll(async () => {
    await removeAcademy(prisma, academyId);
    await removeAcademy(prisma, otherAcademyId);
    await app.close();
  });

  it('creates a key shown once, lists it without the key, and stores only a hash', async () => {
    const res = await request(server())
      .post(api('/integration-keys'))
      .set(as(admin))
      .send({ name: '  Nightly evaluations  ' })
      .expect(201);
    const created = res.body as IntegrationKeyCreated;
    expect(created).toMatchObject({
      name: 'Nightly evaluations',
      lastUsedAt: null,
      revokedAt: null,
    });
    expect(created.key.startsWith(`${created.prefix}_`)).toBe(true);

    const listed = await list();
    expect(listed).toEqual([
      {
        id: created.id,
        name: 'Nightly evaluations',
        prefix: created.prefix,
        createdAt: created.createdAt,
        lastUsedAt: null,
        revokedAt: null,
      },
    ]);
    const row = await prisma.unscoped.integrationKey.findUniqueOrThrow({
      where: { id: created.id },
    });
    expect(row.keyHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(row)).not.toContain(created.key);

    const [entry] = await prisma.unscoped.auditLog.findMany({
      where: { academyId, action: 'integration_key.created' },
    });
    expect(JSON.stringify(entry)).not.toContain(created.key);
  });

  it('revokes, idempotently, and answers 404 for another academy’s key', async () => {
    const created = (
      await request(server())
        .post(api('/integration-keys'))
        .set(as(admin))
        .send({ name: 'Old' })
        .expect(201)
    ).body as IntegrationKeyCreated;
    const first = await request(server())
      .post(api(`/integration-keys/${created.id}/revoke`))
      .set(as(admin))
      .expect(200);
    const again = await request(server())
      .post(api(`/integration-keys/${created.id}/revoke`))
      .set(as(admin))
      .expect(200);
    expect((first.body as IntegrationKey).revokedAt).not.toBeNull();
    expect((again.body as IntegrationKey).revokedAt).toBe((first.body as IntegrationKey).revokedAt);

    await request(server())
      .post(api(`/integration-keys/${created.id}/revoke`))
      .set(as(otherAdmin))
      .expect(404);
    await request(server())
      .post(api(`/integration-keys/${randomUUID()}/revoke`))
      .set(as(admin))
      .expect(404);
    expect(await list(otherAdmin)).toEqual([]);
  });

  it('refuses a blank name (400), an instructor (403) and no login (401)', async () => {
    await request(server())
      .post(api('/integration-keys'))
      .set(as(admin))
      .send({ name: ' ' })
      .expect(400);
    await request(server()).get(api('/integration-keys')).set(as(instructor)).expect(403);
    await request(server())
      .post(api('/integration-keys'))
      .set(as(instructor))
      .send({ name: 'x' })
      .expect(403);
    await request(server()).get(api('/integration-keys')).expect(401);
  });
});
