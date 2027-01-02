# ADR-0018: Passwords are set and changed by the admin

- Status: Accepted
- Date: 2027-01-02
- Amends: [ADR-0013](0013-permissions-in-the-access-token.md) (supersedes its amendment of 2026-10-17 and the SCRUM-54 note on it)
- Jira: SCRUM-88

## Context

Since US-02 (SCRUM-16) the admin gave a new instructor, or an instructor whose password was reset, a temporary password. The user row kept `must_change_password`, the access token carried a `mustChangePassword` claim, and while it was true `PermissionsGuard` answered 403 `PASSWORD_CHANGE_REQUIRED` to everything except `GET /auth/me` and `POST /auth/change-password` (ADR-0013, amendment of 2026-10-17). Any signed-in user could change their own password (`@SignedIn()`).

The academy works differently: the admin decides the instructors' passwords and hands them over, and does not want instructors to change them.

## Decision

- **The admin sets the password.** `POST /instructors` and `POST /instructors/{id}/reset-password` take `password` (renamed from `temporaryPassword`), and the instructor signs in with it and reaches the app at once. A reset still revokes every session of the instructor.
- **The temporary-password mechanism is removed**: the `users.must_change_password` column, the `mustChangePassword` claim, the guard's `PASSWORD_CHANGE_REQUIRED` branch and error code, `@AllowedDuringPasswordChange()` and its list in the route-declarations test, and the web's forced redirect.
- **Changing one's own password is a permission**, `account.change_password:own`, held by the Admin system role only. `POST /auth/change-password` declares `@RequirePermission('account.change_password')` instead of `@SignedIn()`, so an instructor gets 403 `FORBIDDEN`. Like every permission it is checked from the token with no database query (ADR-0013). The migration inserts the key and grants it to every Admin system role, because the deploy never runs the seed.
- A token issued before the change may still carry `mustChangePassword`. The claim is no longer read or required, so such a token stays valid until it expires and nobody is signed out by the deploy.

## Alternatives considered

- Keep `@SignedIn()` and refuse instructors by role name in the handler: a second kind of rule beside permissions, invisible to the route-declarations test and to `x-permission`.
- Keep the column and stop setting it: dead state, and a guard branch that can never fire.
- A `:any` scope: the Admin role would pick it up automatically, but the key is about the caller's own account, which is what `own` means.

## Consequences

- An instructor who forgets their password asks the admin for a reset, which is the only way now.
- The admin, or a future role given the key, changes their own password as before (current password, 422 cases, other sessions ended, 5 attempts a minute).
- The web shows the change-password link and route only with `can('account.change_password')`; the API enforces it.
