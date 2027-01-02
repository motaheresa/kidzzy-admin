# CLAUDE.md

Context for Claude Code sessions in this repository. Read it before changing anything.

## The project

Academy management system for KidzzyCoders, an online kids' coding academy in Egypt. V1 serves this one academy; the data model is multi-tenant so V3 can sell it to other academies as SaaS. It is not a registration system: it manages instructors, students, groups, sessions, attendance, payment cycles, reminders and notifications.

The design documents are linked from `docs/README.md` (PRD, SRS, user flows, wireframes, ERD, backlog, architecture, API design). Decisions are in `docs/adr/`, and the API contract is `docs/api/openapi.yaml`. When code and documents disagree, ask before choosing.

## Private evidence

`private_evidence/` at the repository root is local only: it is in `.gitignore`, `.prettierignore`, both ESLint ignores and the TypeScript excludes, and `.husky/pre-commit` refuses any commit that stages a path under it.

- It holds the original design documents (`project-docs/`, with its own `README.md`), brand notes (`brand-notes.md`) and brand assets (`KC Academy/`: logo, posters, reels).
- It is reference only. Never copy it into the app, except an asset chosen on purpose (for example the logo), which then lives under `apps/web` like any other source file.
- When it disagrees with the repository, the repository wins: ADRs, `openapi.yaml`, the Prisma schema and migrations, and this file.

## Stack and layout

pnpm monorepo (`pnpm-workspace.yaml`):

- `apps/api`: NestJS 11 modular monolith, Prisma 7, PostgreSQL 16, class-validator DTOs. One module per domain under `src/modules/`. `src/app.setup.ts` holds the global config shared by `main.ts` and the e2e tests.
- `apps/web`: React 19 + Vite + Tailwind CSS 4 PWA, Arabic and right-to-left. In development, Vite proxies `/api` to `localhost:3000`, so the app is same-origin like production.
- `packages/shared`: enums, error codes and API types used by both apps, built as ESM and CJS. No runtime logic and no dependencies.

Production: one InterServer VPS managed with aaPanel, at app.kidzzy-coders.com. Nginx serves the built web app and proxies `/api` to the API on 127.0.0.1:3000. PostgreSQL 18. The API is one PM2 process, `kidzzy-api`, owned by the `deploy` user; the repository is `/www/wwwroot/kidzzy-admin`. GitHub Actions builds once and the server does not (ADR-0014, `docs/deployment.md`). No Docker anywhere on the developer's side (ADR-0010).

## Developer machine

Windows 10 with PowerShell, Node 22, pnpm 10 and a native PostgreSQL 16 install. Write commands for PowerShell. Never add Docker. The local database and `apps/api/.env` are set up by the developer, and `.env` is never committed.

## Commands

| Command                                    | Purpose                                  |
| ------------------------------------------ | ---------------------------------------- |
| `pnpm dev`                                 | API (3000) and web (5173) in watch mode  |
| `pnpm lint` / `pnpm typecheck`             | ESLint / TypeScript across the workspace |
| `pnpm test` / `pnpm test:e2e`              | Unit tests / API e2e tests (need the DB) |
| `pnpm build`                               | Production builds (CI runs it)           |
| `pnpm format:check`                        | Prettier check, same as CI               |
| `pnpm lint:api-spec`                       | Validate `docs/api/openapi.yaml`         |
| `pnpm --filter @kidzzy/api prisma:migrate` | Create and apply a migration             |
| `pnpm --filter @kidzzy/api prisma:seed`    | Seed permissions, academy and roles      |

Before opening or updating a pull request, run the fast checks locally: `pnpm lint`, `pnpm typecheck`, `pnpm format:check` and `pnpm test`, plus `pnpm lint:api-spec` when `openapi.yaml` changed, and **only the e2e spec files of the modules the change touches** (for example `pnpm --filter @kidzzy/api test:e2e -- sessions`) against the developer's local database, never a temporary one. Leave the full e2e suite, the build and the drift check to CI: its `quality` job runs everything on a fresh database and must pass before merge. Watch it with `gh pr checks --watch`, and if it fails, fix and push again. Say in the pull request which local checks ran and that the rest is CI.

## Data access

- Only repositories (`*.repository.ts`) query the database (see "Code structure"). They use `TransactionHost.tx`, which is the open transaction or `prisma.db`: queries on every model with `academyId` are limited to the academy in `TenantContext`, and throw `MissingTenantContextError` when there is none.
- `prisma.unscoped` crosses academies; use it only in the seed, background jobs and repository methods whose name and comment say why (today `findLoginCandidates`, `findForRefresh` and `AcademyRepository.listForJobs`), and say why in the pull request.
- On create, still pass `academyId: tenant.requireAcademyId()`: the generated types require it, and the extension rejects any other academy.
- Raw SQL is never scoped automatically; filter by `academy_id` yourself.
- Code outside an HTTP request (jobs, tests) wraps its work in `tenant.run(academyId, fn)`. A `@Cron` job (ADR-0007, `@nestjs/schedule`) lists the academies with `AcademyRepository.listForJobs`, then runs each academy's work inside `tenant.run`, logging a failure per academy so one does not stop the others (see `SessionGenerationJob`).
- Time: timestamps are UTC, but a schedule's time is a local wall-clock time in the academy's IANA zone, and Egypt has daylight saving time. Turn a local date and time into an instant with `occurrenceInstant` (Luxon), never with a fixed offset. "Today" comes from the injectable `Clock`, so tests fix it (`createTestApp({ now })`).
- Changing a group's sessions (US-10): an edit that rebuilds sessions runs in one `@Transactional()` and starts with `GroupRepository.lock` (`SELECT … FOR UPDATE` on the group row), so two edits never interleave. It touches only sessions that are still ahead AND Scheduled (`SessionRegeneration`); Held and Cancelled sessions never change. A slot that sessions still point at is retired (`retired_at`), not deleted, and a retired slot that comes back is revived.
- A reference that may be null stays a composite foreign key through a mirror column: `sessions.slot_id` with `slot_academy_id`, set together by a CHECK and equal to `academy_id`. A plan or cycle is for a student or an instructor: `student_id`/`student_academy_id` and `instructor_id`/`instructor_academy_id`, exactly the pair of `payee_type` set (CHECK). An instructor is paid per group (ADR-0015): an instructor's plan or cycle also has `group_id`/`group_academy_id` (set exactly when `payee_type` is instructor, CHECK), plan versions and cycle numbers are numbered per (instructor, group) pair, and at most one cycle is in progress per pair (partial unique index).
- Money is `numeric(10,2)` in the database, Prisma `Decimal` in code (`toDecimal` / `toMoney` in `modules/prisma/money.ts`) and a decimal string in the API (`"1500.00"`); never a JS number, not even in tests. The web keeps it a string too (`toAmount` in `lib/money`, `formatMoney`).
- An enrollment covers `start_date` to `end_date`, both included and academy-local; `end_date` null is the open one (at most one per student). Leaving on day D (deactivation, transfer) sets `end_date = D - 1`, so a day never belongs to two enrollments. Plans and cycles belong to the student, not the enrollment: a transfer or a return keeps the cycle in progress, and a plan change is a new version from the next cycle.
- A partial unique index lives in `schema.prisma` (`@@unique([studentId], map: "…", where: raw("end_date IS NULL"))`, preview feature `partialIndexes`), so `prisma:check-drift` knows it. Constraints Prisma cannot express (check constraints) go as custom SQL at the end of the migration, created with `prisma migrate dev --create-only` (mind the folder-name rule in "Workflow").
- A new tenant table also gets `@@unique([id, academyId])`. A table that points at it uses a composite foreign key, `(x_id, academy_id)` referencing `x(id, academy_id)`, so a row can never reference another academy's record (SCRUM-57). `students` is the first table built this way.
- Every email or phone that is written or looked up goes through `normalizeEmail` / `normalizePhone` (`src/common/normalize`); the database rejects any other form. Never match them with `mode: 'insensitive'`: Prisma sends it as `ILIKE`, where `%` and `_` are wildcards.

## Code structure

ADR-0011 has the reasons. Each rule below is enforced by ESLint where it can be.

API, per module in `apps/api/src/modules/<module>/`:

```text
dto/                   request DTOs: input shape only (class-validator), never a database lookup
<name>.controller.ts   HTTP only: DTO in, service call, mapped response out
<name>.service.ts      business rules; throws AppException (409 state conflict, 422 contradicting values)
<name>.repository.ts   the only Prisma access, one per aggregate, methods named by intent
<name>.mapper.ts       response builders (toMe): never return a Prisma row
```

- No generic base repository. A module exports its repository when another module needs it (`UsersModule` exports `UserRepository`).
- A service method that writes more than one row is marked `@Transactional()` (`@nestjs-cls/transactional`); every repository call inside it joins the same tenant-scoped transaction. A write that must survive a failure (revoking a session) stays outside it.

Web, in `apps/web/src/`:

```text
app/                        providers (QueryClientProvider) and the app shell
pages/                      one component per screen, composing features and ui
features/<feature>/api/        functions over lib/http, one per endpoint, plus <feature>.keys.ts
features/<feature>/hooks/      TanStack Query useQuery / useMutation over those functions
features/<feature>/components/ the feature's components
features/<feature>/types/      its types
features/<feature>/index.ts    its public API: the only file other folders import
components/ui/atoms/        shadcn/ui primitives on our tokens (button, input, textarea, label, alert, alert-dialog, card, badge, select, table, toggle-group, spinner, skeleton)
components/ui/molecules/    our combinations (FormField, SelectField, TextareaField, PageHeader, EmptyState, ConfirmDialog, SearchInput, Pagination, DetailList, FullScreenMessage, Toaster)
lib/                        http (client), query, errors, routing helpers, hooks (useListParams)
```

- Components never call the API; hooks do. Use the shared ui components before writing a raw element.
- Design system: `docs/design-system.md` (tokens, components, motion, RTL, PWA policy), previewed at `/dev/design-system` in development. Colors come from tokens only (a new text/background pair goes into `src/lib/design-tokens` and its contrast test); logical classes only (ESLint refuses `ml-`, `left-`, `text-right`); motion through `src/lib/motion` presets, which do nothing under prefers-reduced-motion.
- Imports: **`@/` across units, relative inside one** (`@/` = `src/`). A unit is one feature (`features/<name>`), one lib module (`lib/<name>`), `components/ui`, `app`, `pages`, `styles` or `test`. So `@/lib/http`, `@/components/ui`, `@/features/auth` from anywhere else, and `../hooks/useLogin` or `../atoms/input` inside. The local ESLint rule `local/import-style` enforces it and `eslint --fix` rewrites a wrong import.
- Imports flow app → pages → features → ui → lib (`boundaries/dependencies`). A feature imports another feature only through its `index.ts`; `components/ui` never imports a feature, a page or the app.

## Web data flow

ADR-0012 has the reasons; it builds on the layout in ADR-0011.

```text
route (app/router.tsx) -> layout (Public / Protected) -> page -> feature component -> feature hook
  -> useApiQuery / useApiMutation (lib/query) -> feature api function -> http (lib/http) -> AppError (lib/errors)
```

- A signed-in screen is a child route of `ProtectedLayout`; pages only compose feature components and never call data hooks.
- Only `lib/http` calls `fetch`, and only `lib/query` and `app` import `@tanstack/react-query` (both enforced by ESLint). Feature hooks use `useApiQuery`, `useApiMutation` and `useQueryClient` from `lib/query`.
- Query keys come from the feature's key factory (`authKeys.me()`), never a literal array.
- The session is the `['auth', 'me']` query (`useSession`): a `Me`, or `null` when signed out.
- Every error is an `AppError`. Messages live only in `lib/errors/messages.ts` (Arabic, one per `ErrorCode`, plus field messages); never show the server's `detail`. A screen that shows its own errors sets `meta: { errorHandling: 'local' }`; otherwise the global reporter toasts it.
- A 409 code that is about one field (`EMAIL_TAKEN`, `PHONE_TAKEN`, `STUDENT_CODE_TAKEN`) is listed in `CODE_FIELDS` (`lib/errors/messages.ts`), so the error layer also puts its message in `fieldErrors` and the form shows it under that field.
- A list screen keeps its page, search and filters in the URL with `useListParams` (`src/lib/hooks`), so a reload, the back button and a shared link keep them.
- A signed-in screen's route sits inside `RequirePermission` for the permission its main endpoint needs, and its section gets a link in `app/layouts/AppNav.tsx`, shown by permission.
- Queries retry network, timeout and server errors at most twice; mutations never retry.
- A 401 `UNAUTHENTICATED` triggers one shared refresh and one retry. So **an API handler never throws 401 `UNAUTHENTICATED` after a side effect**: only the guard and the refresh endpoint may.
- `returnTo` and any other redirect target go through `safeReturnTo`.
- No offline support. The service worker is our own `apps/web/src/sw.ts` (vite-plugin-pwa `injectManifest` with no injection point): it caches nothing (no precache, no runtime caching, no navigation fallback, no fetch handler), deletes every cache the old worker left, and has a marked place for web push. `scripts/check-build.mjs` fails the build if the built worker gains a precache manifest. Never add caching to it.

## Authorization

ADR-0013 has the reasons. Permission keys are `resource.action:scope` (`packages/shared/src/permissions.ts`).

- Every route declares **exactly one** access rule (fail closed):
  - `@Public()` for anyone (login, refresh, logout, health)
  - `@SignedIn()` for any signed-in user (`/auth/me`)
  - `@RequirePermission('groups.read')` for an action without its scope, matching `x-permission` in openapi.yaml
  - `@IntegrationKey()` for a machine caller with an integration key in `Authorization: Bearer` (ADR-0019): only `POST /integrations/session-evaluations`. `IntegrationKeyGuard` sets the key's academy as the tenant, with no user; the route-declarations test pins the route.
- `test/route-declarations.e2e-spec.ts` walks every route and fails, naming it, when one declares none or several. `PermissionsGuard` also refuses such a route at runtime.
- `PermissionsGuard` (global, after `JwtAuthGuard`) checks the token's `perms` claim, with no database query:
  - the caller holds `action:any` or `action:own` → it passes
  - otherwise → 403 `FORBIDDEN`
- Login and every refresh put the current keys into the token, so a role change applies within 15 minutes.
- **Passwords are the admin's** (ADR-0018, SCRUM-88): the admin sets an instructor's password on create and on reset, and the instructor signs in with it; nobody is forced to change it. Changing one's own password is `@RequirePermission('account.change_password')`, a key only the Admin role holds, so an instructor gets 403. There is no temporary password, no `mustChangePassword` and no `PASSWORD_CHANGE_REQUIRED`.
- The scope pattern: the service asks `AccessContext` and the repository filters.

  ```ts
  @RequirePermission('groups.read')
  @Get()
  list() {
    const scope = this.access.scopeFor('groups.read'); // 'any' | 'own'
    return this.groups.list(scope === 'own' ? { instructorId: this.access.userId } : {});
  }

  @RequirePermission('groups.read')
  @Get(':id')
  async get(@Param('id') id: string) {
    const group = await this.groups.findById(id); // null for another academy's row → 404
    if (!group) throw new AppException(ErrorCode.NotFound, HttpStatus.NOT_FOUND);
    this.access.ensureOwner(this.access.scopeFor('groups.read'), group.instructorId); // not theirs → 403
    return toGroup(group);
  }
  ```

- **Sessions are the exception to "the groups the caller teaches"**: scope `own` sees a session when the caller is the group's current instructor OR the instructor on the session (`SessionsService.canSeeSession`, and the same OR in `SessionRepository`). A former instructor keeps the sessions they taught. Start any session story from that rule (ADR-0006, amendment of 2026-10-22).
- Not theirs (same academy, scope `own`) is **403**. Another academy's record is **404**, because the tenant scope never finds it.
- **The web app only hides or shows.** `usePermissions().can()` / `scopeFor()` and the `RequirePermission` route wrapper (`apps/web/src/app`) never protect data. The API enforces every permission, and its 403 goes through the error layer.
- Tests of a permissioned endpoint use real users of the seeded Admin and Instructor roles; mechanism tests use `test/support/access-test.controller.ts` through `createTestApp({ extraControllers })`.

## Auth and errors

- Every route requires a login through the global `JwtAuthGuard` unless it is `@Public()` (see "Authorization" for the declaration every route needs). The guard fills `TenantContext` from the access token, which is what scopes `prisma.db`.
- Signed-in handlers read the caller from `req.auth` (`AuthenticatedRequest`): `userId`, `academyId`, `sessionId`.
- Never throw 401 `UNAUTHENTICATED` from a handler after it changed something: the web client refreshes and retries such requests once (ADR-0012). Use 403 or 409 for rule failures.
- Throw `AppException(ErrorCode.X, HttpStatus.Y, detail)` for errors the client acts on; `ProblemDetailsFilter` turns every error into RFC 9457 with a stable `code`. Never leak internal messages in `detail`.
- Environment variables are validated at startup in `src/common/config/env.validation.ts`; add a new variable there first and read it with `ConfigService`, which returns the typed value. Tests never change `process.env` at runtime; `createTestApp` takes overrides instead.
- App code logs through Nest's `Logger`, never `console` (ESLint `no-console`).
- Tokens only travel as httpOnly cookies; no endpoint returns a token in a body.
- A session is a family of refresh tokens (ADR-0005): it ends 30 days after login whatever the refreshes (`session_expires_at`), and a token idles out after 7 days. `POST /auth/logout` is `@Public()` and finds the session from the refresh cookie (path `/api/v1/auth`), so it works with an expired access token.

## API conventions

- Base path `/api/v1`, JSON in camelCase, UUID ids, UTC ISO 8601 timestamps, money as decimal strings in EGP.
- Lists: offset pagination returning `{ data, meta }`.
- Errors: RFC 9457 Problem Details with a stable `code` from `ErrorCode` in `packages/shared`.
- State changes are action endpoints, for example `POST /sessions/{id}/held`, `/cancel`, `/reschedule`, `/undo-held`.
- Auth: JWT access and refresh tokens in httpOnly, SameSite=Strict cookies; passwords hashed with argon2.
- Every tenant table has `academy_id`; tenant scoping is applied through nestjs-cls and a Prisma extension, never by hand in each query.
- Permissions are keys shaped `resource.action:scope`, with scope `own` or `any`.
- Design-first: change `openapi.yaml` in the same pull request as the endpoint.

## Business rules to protect

- A session is `scheduled`, `held` or `cancelled`. Only held sessions get a number. A cancelled session takes no number, and the next held session takes it.
- A student's payment cycle counts the group's held sessions, even when the student was absent. An instructor is paid per group (ADR-0015): each (instructor, group) pair has its own plan and its own cycles, and a held session counts only in the cycle of its instructor and its group. When a group changes instructor mid-cycle, the former instructor's cycle for that group stays in progress, takes no new session and continues if they return; nothing is paid early.
- A cycle becomes due when it reaches the plan's session count. There are no partial payments. A plan change applies from the next cycle. Moving a student to another group keeps their current cycle.
- An optional starting count applies to the first cycle only.
- Ratings are 1 to 5 stars. A homework rating of null means there was no homework. Absent students cannot be rated.
- Only the admin can undo a held session, with no time limit.

Each of these needs a test when the code that enforces it is written.

## Workflow

Work is tracked in Jira project `SCRUM`; full rules are in `CONTRIBUTING.md`.

- Never commit to `main`; it is protected, and every change reaches it through a pull request with green CI and a squash merge.
- Branch: `<type>/SCRUM-<n>-<short-description>`, for example `feature/SCRUM-20-create-group`.
- Commits: Conventional Commits with a scope from `commitlint.config.mjs` and the Jira key at the end, for example `feat(groups): create a group with a weekly schedule (SCRUM-20)`.
- One story per pull request, using the template in `.github/pull_request_template.md`.
- A schema change adds a Prisma migration in the same pull request. Never edit an applied migration; add a new one.
- **Production holds real data, and merging to `main` applies every new migration to it** (`prisma migrate deploy` in the deploy job). CI only tests migrations on an empty database. So write every migration to work on a database that already has rows (a default or a backfill in the same migration, constraints that the existing data satisfies) and never assume an empty table. And every pull request that adds a migration states its **production impact** in the PR body ("Production impact" section) and in the report to the developer, as one of:
  - **SAFE**: only adds tables, nullable columns, indexes or constraints that existing rows already satisfy. No action needed.
  - **ACTION BEFORE MERGE**: could fail or behave differently on existing rows (a NOT NULL column, a new CHECK or unique, a data backfill, a type change). Say what could happen and what the developer should do first (for example take a `pg_dump`, or run a check query on production).
  - **DESTRUCTIVE**: drops or rewrites existing data (a dropped column or table, an UPDATE or DELETE of rows). Say exactly what is lost; the developer takes a `pg_dump` before merging.
- **Migration folder names decide the order** Prisma applies them in (`YYYYMMDDHHMMSS_name`, sorted as text). Some were named by hand with future timestamps; the latest is `20261018100000_slot_retirement`, so a migration generated now would sort BEFORE it and break a fresh database. Never pick a timestamp by hand. Until the real clock passes the latest folder, name a new migration with a timestamp just after it (for example `20261018100100_<name>`), and check that `Get-ChildItem apps/api/prisma/migrations` lists it last. Once the real time is past the latest folder, `prisma migrate dev --create-only` names it correctly again.
- To change an accepted ADR, add a new ADR that amends or supersedes it.

## Working with the developer

The developer is learning NestJS and backend engineering through this project. Explain each change as you make it, using the proper technical terms and defining the harder ones. Keep explanations focused on the topic and skip low-level tangents. Let the developer do setup steps such as creating the database or running migrations themselves, and explain what each step does.
