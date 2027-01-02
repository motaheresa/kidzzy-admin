import type { INestApplication } from '@nestjs/common';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { DiscoveryService, MetadataScanner } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import {
  accessDeclarationsOf,
  isAllowedDuringEvaluation,
  isAllowedWhileWaiting,
} from '../src/modules/auth/access.decorators';

// Fail closed (CLAUDE.md, Authorization): every route of the REAL app must declare exactly one of
// @Public(), @SignedIn() or @RequirePermission(). This walks every registered controller method
// with a route, so a new endpoint without a declaration fails CI here, by name.

describe('Route access declarations (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  function routes() {
    const discovery = app.get(DiscoveryService);
    const scanner = app.get(MetadataScanner);
    return discovery.getControllers().flatMap((wrapper) => {
      const controller = wrapper.metatype as (new (...args: never[]) => object) | undefined;
      if (!controller) return [];
      const prototype = controller.prototype as Record<string, unknown>;
      const base = String(Reflect.getMetadata(PATH_METADATA, controller) ?? '');
      return scanner.getAllMethodNames(prototype).flatMap((name) => {
        const handler = prototype[name] as () => unknown;
        const method = Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod | undefined;
        if (method === undefined) return []; // a helper method, not a route
        const path = String(Reflect.getMetadata(PATH_METADATA, handler) ?? '');
        const segments = [base, path].map((p) => p.replace(/^\/+|\/+$/g, '')).filter(Boolean);
        return [
          {
            route: `${RequestMethod[method]} /${segments.join('/')}`,
            declarations: accessDeclarationsOf(handler, controller),
            allowedDuringEvaluation: isAllowedDuringEvaluation(handler),
            allowedWhileWaiting: isAllowedWhileWaiting(handler),
          },
        ];
      });
    });
  }

  it('finds the routes of the app', () => {
    const found = routes().map((r) => r.route);
    expect(found).toEqual(
      expect.arrayContaining(['GET /health', 'POST /auth/login', 'GET /auth/me']),
    );
  });

  it('every route declares exactly one access rule', () => {
    const offenders = routes()
      .filter((r) => r.declarations.length !== 1)
      .map((r) => `${r.route} declares ${r.declarations.length}`);
    expect(offenders).toEqual([]);
  });

  it("changing one's own password needs account.change_password, not just a login (ADR-0018)", () => {
    const changePassword = routes().find((r) => r.route === 'POST /auth/change-password');
    expect(changePassword?.declarations).toEqual([
      { kind: 'permission', action: 'account.change_password' },
    ]);
  });

  it('only the evaluation intake is reached with an integration key (SCRUM-90)', () => {
    // A key reaches this one route; adding @IntegrationKey() anywhere else fails here, by name.
    const keyed = routes()
      .filter((r) => r.declarations.some((d) => d.kind === 'integrationKey'))
      .map((r) => `${r.route} declares ${r.declarations.length}`);
    expect(keyed).toEqual(['POST /integrations/session-evaluations declares 1']);
  });

  it('only GET /auth/me works while the account is on the waiting list (SCRUM-89)', () => {
    // Adding @AllowedWhileWaiting() to any other route fails here, by name: a waiting account
    // reaches no data until the admin activates it. Logout is @Public(), so it never waits.
    const allowed = routes()
      .filter((r) => r.allowedWhileWaiting)
      .map((r) => r.route)
      .sort();
    expect(allowed).toEqual(['GET /auth/me']);
  });

  it('only these routes work while an evaluation must be written (US-42)', () => {
    // Adding @AllowedDuringEvaluation() to any other route fails here, by name: an instructor with
    // a pending evaluation writes it before reaching anything else. Public routes never wait.
    const allowed = routes()
      .filter((r) => r.allowedDuringEvaluation)
      .map((r) => r.route)
      .sort();
    expect(allowed).toEqual([
      'GET /auth/me',
      'GET /me/evaluation-requests',
      'POST /auth/change-password',
      'POST /evaluation-requests/:id/submit',
    ]);
  });
});
