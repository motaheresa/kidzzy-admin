import type { ExecutionContext } from '@nestjs/common';
import {
  AllowedDuringEvaluation,
  AllowedWhileWaiting,
  IntegrationKey,
  Public,
  RequirePermission,
  SignedIn,
} from './access.decorators';
import { PermissionsGuard } from './permissions.guard';

// Decorated handlers to run the guard against, as Nest would.
class Routes {
  @Public() open() {}
  @SignedIn() signedIn() {}
  @RequirePermission('groups.read') readGroups() {}
  undeclared() {}
  @Public() @SignedIn() twice() {}
  @RequirePermission('account.change_password') @AllowedDuringEvaluation() changePassword() {}
  @RequirePermission('evaluations.write') @AllowedDuringEvaluation() submitEvaluation() {}
  @SignedIn() @AllowedDuringEvaluation() @AllowedWhileWaiting() me() {}
  @IntegrationKey() intake() {}
  @IntegrationKey() @Public() keyAndPublic() {}
}

@RequirePermission('payments.read')
class ClassLevel {
  inherited() {}
  @Public() overridden() {}
}

function contextFor(
  controller: new () => object,
  method: string,
  auth?: {
    permissions: string[];
    pendingEvaluation?: boolean;
    waitingList?: boolean;
    mustChangePassword?: boolean;
  },
): ExecutionContext {
  const handler = (controller.prototype as Record<string, () => void>)[method];
  return {
    getHandler: () => handler,
    getClass: () => controller,
    switchToHttp: () => ({ getRequest: () => (auth ? { auth } : {}) }),
  } as unknown as ExecutionContext;
}

const status = (fn: () => unknown) => {
  try {
    fn();
    return 'allowed';
  } catch (error) {
    return (error as { getStatus?: () => number }).getStatus?.() ?? 'threw';
  }
};

const codeOf = (fn: () => unknown) => {
  try {
    fn();
    return 'allowed';
  } catch (error) {
    return (error as { code?: string }).code;
  }
};

describe('PermissionsGuard', () => {
  const guard = new PermissionsGuard();
  const signedIn = (permissions: string[] = []) => ({ permissions, pendingEvaluation: false });

  describe('while the account is on the waiting list (SCRUM-89)', () => {
    const waiting = (permissions: string[] = []) => ({ permissions, waitingList: true });

    it.each([
      ['a permission route the user holds', 'readGroups', ['groups.read:any']],
      ['a signed-in route', 'signedIn', []],
      ['an evaluation route', 'submitEvaluation', ['evaluations.write:own']],
    ])('refuses %s with ACCOUNT_WAITING (403)', (_label, method, permissions) => {
      const run = () => guard.canActivate(contextFor(Routes, method, waiting(permissions)));
      expect(status(run)).toBe(403);
      expect(codeOf(run)).toBe('ACCOUNT_WAITING');
    });

    it('lets an @AllowedWhileWaiting() route and a public route through', () => {
      expect(status(() => guard.canActivate(contextFor(Routes, 'me', waiting())))).toBe('allowed');
      expect(status(() => guard.canActivate(contextFor(Routes, 'open', waiting())))).toBe(
        'allowed',
      );
    });

    it('comes before the evaluation gate', () => {
      const both = { permissions: ['groups.read:any'], waitingList: true, pendingEvaluation: true };
      expect(codeOf(() => guard.canActivate(contextFor(Routes, 'readGroups', both)))).toBe(
        'ACCOUNT_WAITING',
      );
    });
  });

  describe('while an evaluation must be written (US-42)', () => {
    const pending = (permissions: string[] = []) => ({ permissions, pendingEvaluation: true });

    it.each([
      ['a permission route the user holds', 'readGroups', ['groups.read:any']],
      ['a signed-in route', 'signedIn', []],
    ])('refuses %s with EVALUATION_REQUIRED (403)', (_label, method, permissions) => {
      const run = () => guard.canActivate(contextFor(Routes, method, pending(permissions)));
      expect(status(run)).toBe(403);
      expect(codeOf(run)).toBe('EVALUATION_REQUIRED');
    });

    it('lets an @AllowedDuringEvaluation() route and a public route through', () => {
      const writer = pending(['evaluations.write:own']);
      expect(status(() => guard.canActivate(contextFor(Routes, 'submitEvaluation', writer)))).toBe(
        'allowed',
      );
      const admin = pending(['account.change_password:own']);
      expect(status(() => guard.canActivate(contextFor(Routes, 'changePassword', admin)))).toBe(
        'allowed',
      );
      expect(status(() => guard.canActivate(contextFor(Routes, 'open', pending())))).toBe(
        'allowed',
      );
    });

    it('still checks the permission of an allowed route', () => {
      expect(
        codeOf(() => guard.canActivate(contextFor(Routes, 'submitEvaluation', pending([])))),
      ).toBe('FORBIDDEN');
    });

    it('says EVALUATION_REQUIRED before FORBIDDEN, so the client knows what to do', () => {
      expect(codeOf(() => guard.canActivate(contextFor(Routes, 'readGroups', pending())))).toBe(
        'EVALUATION_REQUIRED',
      );
    });
  });

  describe("changing one's own password (ADR-0018)", () => {
    it('is only for account.change_password, which only the admin holds', () => {
      const run = (permissions: string[]) => () =>
        guard.canActivate(contextFor(Routes, 'changePassword', signedIn(permissions)));
      expect(status(run(['account.change_password:own']))).toBe('allowed');
      // An instructor holds no such key: 403 FORBIDDEN.
      expect(codeOf(run(['sessions.read:own', 'groups.read:own']))).toBe('FORBIDDEN');
    });
  });

  it('ignores mustChangePassword on a token issued before SCRUM-88', () => {
    const flagged = { permissions: ['groups.read:any'], mustChangePassword: true };
    expect(status(() => guard.canActivate(contextFor(Routes, 'readGroups', flagged)))).toBe(
      'allowed',
    );
  });

  describe('an @IntegrationKey() route (SCRUM-90)', () => {
    const withKey = (integration?: object) =>
      ({
        getHandler: () => (Routes.prototype as unknown as Record<string, () => void>).intake,
        getClass: () => Routes,
        switchToHttp: () => ({ getRequest: () => (integration ? { integration } : {}) }),
      }) as unknown as ExecutionContext;

    it('passes once IntegrationKeyGuard attached the key, and is 401 without it', () => {
      expect(status(() => guard.canActivate(withKey({ keyId: 'k', academyId: 'a' })))).toBe(
        'allowed',
      );
      expect(status(() => guard.canActivate(withKey()))).toBe(401);
    });

    it('counts as one rule: with another one the route is refused', () => {
      expect(status(() => guard.canActivate(contextFor(Routes, 'keyAndPublic')))).toBe(403);
    });
  });

  it('lets anyone through a @Public() route, even without a login', () => {
    expect(status(() => guard.canActivate(contextFor(Routes, 'open')))).toBe('allowed');
  });

  it('lets any signed-in user through a @SignedIn() route, and refuses without a login', () => {
    expect(status(() => guard.canActivate(contextFor(Routes, 'signedIn', signedIn())))).toBe(
      'allowed',
    );
    expect(status(() => guard.canActivate(contextFor(Routes, 'signedIn')))).toBe(401);
  });

  it.each([
    [['groups.read:any'], 'allowed'],
    [['groups.read:own'], 'allowed'],
    [['groups.update:any', 'students.read:own'], 403],
    [[], 403],
  ])('@RequirePermission("groups.read") with %j -> %s', (permissions, expected) => {
    expect(
      status(() => guard.canActivate(contextFor(Routes, 'readGroups', signedIn(permissions)))),
    ).toBe(expected);
  });

  it('fails closed: a route with no declaration is refused (403), even for an admin', () => {
    const admin = signedIn(['groups.read:any', 'payments.manage:any']);
    expect(status(() => guard.canActivate(contextFor(Routes, 'undeclared', admin)))).toBe(403);
  });

  it('fails closed: a route with two declarations is refused (403)', () => {
    expect(status(() => guard.canActivate(contextFor(Routes, 'twice', signedIn())))).toBe(403);
  });

  it('uses the controller-level declaration when the handler has none', () => {
    expect(
      status(() =>
        guard.canActivate(contextFor(ClassLevel, 'inherited', signedIn(['payments.read:own']))),
      ),
    ).toBe('allowed');
    expect(status(() => guard.canActivate(contextFor(ClassLevel, 'inherited', signedIn())))).toBe(
      403,
    );
    expect(status(() => guard.canActivate(contextFor(ClassLevel, 'overridden')))).toBe('allowed');
  });
});
