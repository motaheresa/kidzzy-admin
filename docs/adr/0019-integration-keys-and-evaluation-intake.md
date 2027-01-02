# ADR-0019: Integration keys and the session evaluation intake

- Status: Accepted
- Date: 2027-01-02
- Relates to: [ADR-0013](0013-permissions-in-the-access-token.md), [ADR-0006](0006-tenancy-rbac.md)
- Jira: SCRUM-90

## Context

A scheduled Claude task reviews each recorded Google Meet session every night and writes an evaluation: a score, a band, graded criteria, a report for the admin and a copy for the instructor. It must post them to the API. It is a machine: it has no user, cannot hold the httpOnly cookies the web uses, and has no role or permission keys. It must only ever write evaluations, and only for its own academy. The evaluation names the meeting by its Meet code and time; nothing else links the recording to one of our sessions.

## Decision

**A fourth access rule.** Besides `@Public()`, `@SignedIn()` and `@RequirePermission()`, a route may declare `@IntegrationKey()`. It counts as one rule, so the route-declarations test and `PermissionsGuard` still refuse a route with none or several, and the test pins the one route that has it: `POST /integrations/session-evaluations`.

- `JwtAuthGuard` skips such a route, like a public one.
- A global `IntegrationKeyGuard`, between `JwtAuthGuard` and `PermissionsGuard`, reads `Authorization: Bearer <key>`. It looks the key up by its hash through `IntegrationKeyRepository.findActiveByHash`, the one unscoped method, because no academy is known before the key is found. It refuses a missing, malformed, unknown or revoked key with 401.
- It then puts the key's academy into `TenantContext` with no user, so every scoped query of the request is limited to that academy, exactly as for a signed-in user. It also records `last_used_at`.
- `PermissionsGuard` lets the route through only when the key guard attached the key, so a route that somehow skipped it fails closed.
- Every other route still needs the JWT cookie, so a key reaches nothing else.
- The route has its own throttler, 60 requests a minute per key.

**Keys hashed with SHA-256.** A key is `kc_<8 random characters>_<32 random bytes, base64url>`. It is shown once, when the admin creates it, and only its SHA-256 and its prefix are stored.

- Passwords need a slow hash (argon2) because people choose guessable ones, and a slow hash makes trying guesses against a stolen hash expensive.
- A key is 256 random bits, so there is nothing to guess, and a fast hash protects it just as well.
- A fast hash also allows the key to be found with an indexed equality lookup on every request. A slow, salted hash would mean no lookup and a deliberate delay on every call.

**Matching by meet code.** Marking a session Held takes its Meet link: required for an instructor, optional for the admin. The link is validated and only its code is stored on the session.

- The code is the only identifier both the recording and our session have.
- An evaluation links to the newest Held session of that code whose scheduled start is not after the recording time plus a 30-minute grace (`EARLY_RECORDING_GRACE_MINUTES`), and to that session's own instructor, not the group's current one. With no such session it stays unlinked, and the admin can link it by hand.
- **Why the grace:** an instructor often opens the Meet, and starts its recording, a few minutes before the scheduled time, so the recording time can be earlier than the session's start. Without the grace, such a recording would go to last week's session of the same reused code. Thirty minutes covers an early start and is far shorter than the week between two sessions of a group, so it never reaches the next session.
- A group usually keeps the same Meet link every week. So when a session gets its code (Held, or corrected), it also takes every evaluation of that code recorded at or after its start minus the same 30 minutes that is unlinked, or that was linked automatically to an earlier session.
- A link the admin made by hand never moves.
- Undoing a Held session unlinks its evaluations.
- The same meet code and recording time sent twice is the same evaluation: the second answers 200 with the stored row.

## Alternatives considered

- **A service account with a JWT:** a fake user with a password would be a login that can be misused as a person. Its token would also need refreshing, and it would get permissions beyond the one route.
- **argon2 for the keys:** no security gain for random keys, and no lookup by hash.
- **Matching by group and time:** the recording does not know our groups. Time alone is ambiguous when two groups meet at once.

## Consequences

- A leaked key can only post evaluations to its own academy, is rate-limited, and is revoked at once by the admin.
- An evaluation can be wrong until the instructor marks the session Held with the right link. The relink rule repairs the common case, the reused weekly code, automatically, and the admin fixes the rest by hand.
- Delivery of the instructor copy, with its edit window and notifications, is SCRUM-91. This ADR does not change ADR-0013: permissions still live in the access token for every user route.
