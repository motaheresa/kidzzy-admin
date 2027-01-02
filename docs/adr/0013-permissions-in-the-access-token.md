# ADR-0013: Permissions carried in the access token

- Status: Accepted
- Date: 2026-10-16
- Relates to: [ADR-0005](0005-jwt-httponly-cookies.md), [ADR-0006](0006-tenancy-rbac.md)
- Jira: SCRUM-15

## Context

ADR-0006 decided that a PermissionsGuard checks a `resource.action:scope` key on every endpoint. Almost every request of the app will need that check, and the API runs as a single instance on a shared server (ADR-0009). The access token already lives only 15 minutes and is replaced by a refresh (ADR-0005), and the refresh already reads the user from the database to refuse a deactivated one.

## Decision

Login and every refresh write the user's current permission keys into the access token as the claim `perms`, read from the user's roles at that moment. `PermissionsGuard` checks the route's `@RequirePermission('resource.action')` against those keys, with no database query: `:any` or `:own` lets the caller in, and the service asks `AccessContext.scopeFor()` which one applies. A role change, a removed permission or a deactivation therefore applies at the next refresh, within the access token's 15 minutes. `GET /auth/me` and the refresh refuse an inactive user at once. A token without `perms` is invalid (401).

## Alternatives considered

- A database lookup on every request (user, roles, permissions): always current, but one or more queries on every call for a delay nobody needs in an academy back office, and the most load-sensitive part of the shared server.
- A cache of permissions per user with invalidation on role changes: current within seconds, but another moving part (invalidation on every role and permission write, and across instances later).
- A server-side session store: the stateless access token is what ADR-0005 chose.

## Consequences

- Permission checks cost nothing per request, and a deactivated user is signed out within 15 minutes, at the latest at the next refresh.
- The access cookie grows with the number of keys: about 1 KB for the Admin's 21 keys, and an e2e test keeps it under 2 KB (the browser limit is 4 KB). If the catalog grows a lot, the claim can switch to short codes.
- Anything that must take effect at once (for example a security incident) revokes the user's sessions instead of waiting for the refresh.

## Amendment (2026-10-17, SCRUM-16): the mustChangePassword claim

> Superseded by [ADR-0018](0018-admin-managed-passwords.md) (SCRUM-88): the claim, the column and `@AllowedDuringPasswordChange()` are removed, and changing one's own password needs `account.change_password`.

The same mechanism carries one more claim. Login and every refresh write `mustChangePassword` from the user row, and a token without it is invalid (401). While it is true, `PermissionsGuard` answers 403 `PASSWORD_CHANGE_REQUIRED` to every non-public route except the three marked `@AllowedDuringPasswordChange()`: `GET /auth/me`, `POST /auth/logout` and `POST /auth/change-password`. Still no database query per request. An admin's password reset revokes every session of the instructor, so no device keeps a token without the flag beyond its 15 minutes; a change of password revokes them too and gives the current device a new session. `test/route-declarations.e2e-spec.ts` pins the list of allowed routes. This extends the decision above without changing it, so it is a note here rather than a new ADR.

## Note (2026-11-04, SCRUM-54): logout is public

The amendment above lists three allowed routes. Since SCRUM-54, `POST /auth/logout` is `@Public()` (it finds the session from the refresh cookie, so it works with an expired access token) and is no longer marked `@AllowedDuringPasswordChange()`. Only `GET /auth/me` and `POST /auth/change-password` are. A public route never waits on a password change, so the behavior for a user with a temporary password is unchanged: they can still sign out. `test/route-declarations.e2e-spec.ts` pins the two routes.

## Amendment (2026-11-19, SCRUM-87): the pendingEvaluation claim

A second gate uses the same mechanism (US-42). Login and every refresh write `pendingEvaluation` into the access token: true when the user has a pending evaluation request that blocks (one from the admin always, one made by a Due student cycle while the academy setting `evaluations_required` is on). A token without the claim is invalid (401), so a token issued before this change is refreshed once. While it is true, `PermissionsGuard` answers 403 `EVALUATION_REQUIRED` to every non-public route except those marked `@AllowedDuringEvaluation()`: `GET /auth/me`, `POST /auth/change-password`, `GET /me/evaluation-requests` and `POST /evaluation-requests/{id}/submit`. The password gate is checked first, then the evaluation gate, then the permission, so the client always learns the reason it can act on. Still no database query per request: it lives in the token for the same reason as the permissions and the password flag, and it has the same lag, up to the 15 minutes of an access token, when a request is created after the token was issued. The web closes that gap on its side: `GET /auth/me` returns `pendingEvaluations` counted from the database, the app opens the evaluation screen as soon as it is above zero, it refreshes the session after a Held that made a student cycle Due and after the last evaluation is written, and any 403 `EVALUATION_REQUIRED` refetches the user. `test/route-declarations.e2e-spec.ts` pins the four allowed routes. This extends the decision above without changing it, so it is a note here rather than a new ADR.

## Note (2027-01-02, SCRUM-89): the waitingList claim

A third gate uses the same mechanism. An instructor on the waiting list (`users.on_waiting_list`, only while `is_active`) signs in, and login and every refresh write `waitingList: true` into the access token. A token without the claim is invalid (401), so a token issued before this change is refreshed once. While it is true, `PermissionsGuard` answers 403 `ACCOUNT_WAITING` to every non-public route except those marked `@AllowedWhileWaiting()`: only `GET /auth/me`, which returns `status: waiting` read from the database. The waiting gate is checked first, then the evaluation gate, then the permission. `test/route-declarations.e2e-spec.ts` pins the one allowed route. Moving an instructor to the waiting list revokes their sessions in the same transaction, so a device holding a token without the gate loses it at its next refresh, as with a deactivation; activating them revokes nothing, since the account only gains access, and the web's waiting screen asks for a refresh at once. This extends the decision above without changing it, so it is a note here rather than a new ADR.
