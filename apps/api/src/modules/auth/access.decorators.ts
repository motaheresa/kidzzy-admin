import { SetMetadata } from '@nestjs/common';
import type { PermissionAction } from '@kidzzy/shared';

// Every route declares EXACTLY ONE access rule (fail closed, CLAUDE.md "Authorization"):
//   @Public()                      anyone, no login (login, refresh, health)
//   @SignedIn()                    any signed-in user (/auth/me)
//   @RequirePermission('x.y')      a signed-in user holding x.y:any or x.y:own
//   @IntegrationKey()              a machine caller with an integration key (SCRUM-90, ADR-0019)
// PermissionsGuard refuses a route that declares none or several, and
// test/route-declarations.e2e-spec.ts fails CI before such a route ships.

export const IS_PUBLIC_KEY = 'isPublic';
export const SIGNED_IN_KEY = 'access:signedIn';
export const PERMISSION_KEY = 'access:permission';
export const INTEGRATION_KEY_KEY = 'access:integrationKey';

/** Anyone may call this route, without a login. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** Any signed-in user may call this route, whatever their permissions. */
export const SignedIn = () => SetMetadata(SIGNED_IN_KEY, true);

/**
 * The caller needs `action` with either scope (`:any` or `:own`), e.g. 'groups.read' as in
 * x-permission of openapi.yaml. The service then asks AccessContext.scopeFor(action) which one.
 */
export const RequirePermission = (action: PermissionAction) => SetMetadata(PERMISSION_KEY, action);

/**
 * A machine caller authenticated by an integration key in `Authorization: Bearer` (SCRUM-90): the
 * nightly evaluation task. No user, no cookie, no permissions: IntegrationKeyGuard checks the key
 * and sets the key's academy as the tenant. JwtAuthGuard skips these routes. Only the intake
 * route has it, and test/route-declarations.e2e-spec.ts pins that.
 */
export const IntegrationKey = () => SetMetadata(INTEGRATION_KEY_KEY, true);

/** True when the handler or its controller is marked @IntegrationKey(). */
export function isIntegrationKeyRoute(
  handler: DecoratedTarget,
  controller: DecoratedTarget,
): boolean {
  return accessDeclarationsOf(handler, controller).some((d) => d.kind === 'integrationKey');
}

export const ALLOWED_WHILE_WAITING_KEY = 'access:allowedWhileWaiting';

/**
 * A signed-in route that still works while the account is on the waiting list (SCRUM-89): only
 * /auth/me, which the web needs to show the waiting screen. Every other non-public route answers
 * 403 ACCOUNT_WAITING until the admin activates the account. It is not an access rule: the route
 * still declares exactly one of the three above. test/route-declarations.e2e-spec.ts pins the
 * list by name.
 */
export const AllowedWhileWaiting = () => SetMetadata(ALLOWED_WHILE_WAITING_KEY, true);

/** True when the handler is marked @AllowedWhileWaiting() (never the class). */
export function isAllowedWhileWaiting(handler: DecoratedTarget): boolean {
  return Reflect.getMetadata(ALLOWED_WHILE_WAITING_KEY, handler) === true;
}

export const ALLOWED_DURING_EVALUATION_KEY = 'access:allowedDuringEvaluation';

/**
 * A signed-in route that still works while the user has an evaluation to write (US-42): /auth/me,
 * /auth/change-password and the two evaluation routes (list mine, submit). Every other non-public
 * route answers 403 EVALUATION_REQUIRED until it is written. It is not an access rule: the route
 * still declares exactly one of the three above. test/route-declarations.e2e-spec.ts pins the
 * list by name.
 */
export const AllowedDuringEvaluation = () => SetMetadata(ALLOWED_DURING_EVALUATION_KEY, true);

/** True when the handler is marked @AllowedDuringEvaluation() (never the class). */
export function isAllowedDuringEvaluation(handler: DecoratedTarget): boolean {
  return Reflect.getMetadata(ALLOWED_DURING_EVALUATION_KEY, handler) === true;
}

export type AccessDeclaration =
  | { kind: 'public' }
  | { kind: 'signedIn' }
  | { kind: 'permission'; action: PermissionAction }
  | { kind: 'integrationKey' };

// eslint-disable-next-line @typescript-eslint/no-unsafe-function-type
type DecoratedTarget = Function;

function declarationsOn(target: DecoratedTarget): AccessDeclaration[] {
  const found: AccessDeclaration[] = [];
  if (Reflect.getMetadata(IS_PUBLIC_KEY, target) === true) found.push({ kind: 'public' });
  if (Reflect.getMetadata(SIGNED_IN_KEY, target) === true) found.push({ kind: 'signedIn' });
  const action = Reflect.getMetadata(PERMISSION_KEY, target) as PermissionAction | undefined;
  if (action) found.push({ kind: 'permission', action });
  if (Reflect.getMetadata(INTEGRATION_KEY_KEY, target) === true) {
    found.push({ kind: 'integrationKey' });
  }
  return found;
}

/**
 * The access rules a route declares: on the handler, or, when the handler declares none, on its
 * controller class. A valid route has exactly one.
 */
export function accessDeclarationsOf(
  handler: DecoratedTarget,
  controller: DecoratedTarget,
): AccessDeclaration[] {
  const onHandler = declarationsOn(handler);
  return onHandler.length > 0 ? onHandler : declarationsOn(controller);
}
