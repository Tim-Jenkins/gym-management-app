# Gym management app

A Next.js (App Router) and TypeScript app for running a gym. This repo is set up as a kitchen: the codebase, checks and hooks are built so that the easy path for an agent is the right one, and nothing counts as done until it has been proven on the running app.

For any non-trivial task, use the `kitchen` skill (`/kitchen <task>`). It picks a playbook and runs the loop below.

This is Next.js 16, which differs from what you may remember. Before using a Next.js API you're unsure of, read the matching guide in `node_modules/next/dist/docs/`. `AGENTS.md` is written by `next dev`; keep it committed.

## The loop

1. State the intent and an observable done predicate.
2. Read the feature, its map file, and its git history. Copy the nearest good example.
3. Make the gap visible first: a failing journey or test.
4. Make the smallest change. When a lint or type error fires, do what its message says.
5. `npm run check` passes.
6. `npm run verify -- run <journeys>` passes for every feature you touched, then `run all`.
7. The `verifier` subagent checks the change independently.
8. Open a PR with the evidence. Never push to main.
9. Merge it yourself once the verifier passed and CI is green on the same up-to-date head (the `kitchen` skill's merge rules). The operator reads the run report, not the PRs.
10. If you were corrected, run the `correct` skill.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Dev server on :3000. Starts a local Postgres in `.data/postgres` (or uses `DATABASE_URL` if set) and applies migrations first |
| `npm run db:generate -- --name <what>` | After changing `src/lib/server/schema.ts`: write the next SQL migration into `drizzle/` |
| `npm run db:migrate` | Apply pending migrations to `DATABASE_URL_UNPOOLED` (or `DATABASE_URL`). Forward only. Vercel deploys do this themselves (`npm run build`), so it is for a one-off by hand |
| `npm run build` | `scripts/migrate-deployment.mjs`, then `next build`. On a Vercel preview or production build (`VERCEL=1`) it first migrates that deployment's database and fails the deploy if the migration fails; anywhere else (locally, CI) it skips the migration |
| `npm run check` | Typecheck, lint, suppression check, unit tests, lint-rule tests. The gate for every commit. |
| `npm run verify -- run all` | Launch an isolated app, drive every journey with Playwright, keep evidence in `.verify/evidence/` |
| `npm run verify -- list` | Journeys available |

## Architecture

- `src/app/`: routes only. A page imports a feature's public API and renders it.
  - `src/app/(staff-portal)/` and `src/app/(member-portal)/portal/`: each portal's routes under its own root layout. Staff URLs have no prefix; staff pages go under `(staff-portal)/(signed-in)/` (only `sign-in/` and `setup/[token]/` are outside it), and member portal pages that need a signed-in member go under `portal/(signed-in)/`.
- `src/features/<feature>/`: everything for one feature.
  - `index.ts`: the only thing other code may import.
  - `model.ts`: zod schemas, types, pure logic, with `model.test.ts` next to it.
  - `server/`: data access (`repository.ts`) and server actions (`actions.ts`). Starts with `import "server-only"` or `"use server"`.
  - `ui/`: components. Client components get data as props or call server actions.
- `src/lib/server/`: shared server code (env, database, storage). Storage is Postgres through Drizzle: the tables are in `schema.ts`, and the migrations are plain SQL in `drizzle/`, written by `npm run db:generate` and applied forward only (by `npm run dev`, `verify`, the unit tests' setup, every Vercel preview and production build before `next build`, and `npm run db:migrate`, never at app startup). Each table is a collection behind one feature's repository: the repository maps rows to its zod model with `collection(table, Model, { toRow, fromRow })` and owns one `createStore([collections])`. Reads outside a change use `store.read`, and writes happen only through the `Writer` its `change()` hands you, after reading the same collection with that writer. A `change()` is a database transaction (a change started inside another joins its transaction, so a booking and the credit it spends commit or roll back together). Work that spans several features' stores and must see an unchanged gym from its check to its last write runs in `changeTogether([tables], apply)`, which locks those tables first; loading demo data does this. A helper that reads for a change takes that `Writer` as a required argument (e.g. `readBookings(writer)`); reads for pages are separate store reads (e.g. `listBookings()`).
- `src/lib/server/auth.ts`: sign-in with Better Auth (email and password, no plugins), in the same database. Member-portal pages and actions get the member only from `requireMember()`, which reads the signed-in account, never from an id the client sends. Members come to exist only by signing up (`signUpMember`), so journeys create them through `journeys/lib/members.mjs`. An account's `kind` is `member` or `staff`, never both, and each portal has its own session cookie. Staff accounts come from `npm run create-first-staff` (the first one) and the `/staff` page (`src/features/staff/`); journeys sign in as staff with `journeys/lib/staff.mjs`.
- Databases: `npm run dev` uses `.data/postgres`, each `verify` run starts its own Postgres in `.verify/runs/<id>/postgres`, and the unit tests start one Postgres per `vitest` run (`scripts/test-database-server.mjs`) with a database per test file (`setUpTestDatabase()` empties it before each test). All are real Postgres from the `embedded-postgres` binaries; production uses `DATABASE_URL`.
- New feature: copy the shape of `src/features/members/`, then add its map file and journey in `.claude/skills/verify-gym-app/`.

## Rules and what enforces them

Each rule is enforced by a check, not by this file. If a rule here has no enforcer, the `correct` skill should give it one.

| Rule | Enforced by |
|---|---|
| Features import each other only through `index.ts`; features never import `src/app` | `kitchen/feature-boundaries` |
| Client components never import server code (except `server/actions`) | `kitchen/client-server-boundary` |
| Files in `server/` folders are marked server-only | `kitchen/server-files-marked` |
| Filesystem and Node built-ins only in `server/` folders | `kitchen/data-access-in-server` |
| Client components never `.bind` arguments onto a server action (a form posted before hydration hangs, issue #101); send ids as a hidden input or the submit button's value and read them with `form.get` | `kitchen/no-bound-server-action` |
| No `useEffect`/`useLayoutEffect` in product code | `kitchen/no-use-effect` |
| No timers (`setTimeout`, `requestAnimationFrame`, …) in UI code | `kitchen/no-imperative-timers` |
| No comments in `src/`: say it in names, types or tests | `kitchen/no-comments` |
| Every staff page, layout and server action checks the signed-in account is staff itself (`await requireStaff()` from `@/features/staff` first), not only a layout or middleware; only staff sign-in and setup links are public | `src/lib/server/staff-only.test.ts` finds every staff page and layout under `src/app/(staff-portal)/` and every export of each feature's `server/actions.ts`, calls each signed out and as a member (also with the member's session in the staff cookie) and expects a redirect to `/sign-in`; member-portal actions likewise refuse a staff session. A new public one must be added to its allowlist. |
| Member-portal code (`src/app/(member-portal)/`, `src/features/member-portal/`) never uses staff portal UI: no staff routes, no components other features export (ADR 0002) | `kitchen/member-portal-no-staff-ui` |
| A collection is written only inside a `change()` of a store that owns it, after that change has read it, one change per collection at a time (no lost updates). Build the new items from that read: the check proves the read happened, not that the write used it. | `store` exports no read-for-write or write function. `createStore([collections])` runs each change in a transaction that first takes `LOCK TABLE … IN SHARE ROW EXCLUSIVE MODE` on every table it owns, so changes to the same table run one at a time across every server and connection while plain reads go on; `store.test.ts`, the repository tests and the bookings operations tests run overlapping changes on separate connections to real Postgres; the ones where changes read and rewrite the same rows (same item edits, duplicate checks, credit spends, same-session edits, booking vs. ending a membership) fail without the lock. Overlapping additions of different rows pass either way, because the `Writer` only inserts the rows that are new. Its `Writer` throws `ForeignCollectionError` for a collection the store doesn't own, `WriteWithoutReadError` if the change didn't read that collection first, and `WriteOutsideChangeError` once the change has finished, and it writes only the rows that differ from that read. A helper that reads or writes inside a change takes a `Writer`, and `store` doesn't export `Reader`, so a read inside a change that leaves out the writer, or passes the store, is a type error. Calling `store.read` or a `list…` store read there still compiles (it reads inside the same transaction); the write then throws `WriteWithoutReadError`. |
| The Drizzle schema and the SQL migrations agree | `src/lib/server/schema.test.ts` fails when `schema.ts` differs from the latest migration snapshot: run `npm run db:generate`. |
| No `as`, `any` or `!`; parse unknown data with zod | `typescript-eslint` strict, `consistent-type-assertions: never`, strict `tsconfig.json` |
| No `@ts-ignore`/`@ts-expect-error`; lint suppressions need a reason; `kitchen/*` can't be suppressed | `scripts/check-suppressions.mjs` |
| A lint error is fixed as soon as it's written | `.claude/hooks/lint-file.mjs` (after every edit) |
| Don't finish (or let a worktree subagent finish) with failing checks, or with `src/` changes on the branch whose covering journeys haven't passed since | `.claude/hooks/stop-gate.mjs` on `Stop` and `SubagentStop`, journey `covers` |
| Gates (the files in `scripts/gates.mjs`) change only with the operator's approval | CI `gates` job (fails until the operator adds the `gate-change` label; runs from `main`, so a PR can't change it), `.github/CODEOWNERS`. Locally, `.claude/hooks/protect-gates.mjs` asks before an edit, as early feedback. |
| Journeys aren't weakened: removed or changed assertions are listed for the verifier | `npm run verify -- audit <base>` |
| Nothing reaches main except a PR with green CI | GitHub branch protection on `main` (required checks: `check`, `verify`, `gates`) |
| A PR merges only with green CI on a head that is up to date with `main` | GitHub ruleset on `main` (required checks, branches up to date), merged with `gh pr merge --auto` |
| A PR merges only after the verifier passed on that head, or on an earlier head where `main` has since touched none of the PR's files | `verdict` status from `.github/workflows/verdict.yml` running `scripts/check-verdict.mjs` (from `main`) over comments by repo members whose first line is `VERDICT: <PASS|ISSUES|BLOCKED> on <40-character sha>` (the verifier posts its own report). A pass on an earlier head counts only if main has since touched none of the PR's files and the PR's own diff is unchanged. Required once the operator adds `verdict` to the `main` ruleset. A verdict comment can be forged; the check stops forgetting, not lying. |
| Gate changes merge only with the operator's `gate-change` label | CI `gates` job |
| Migrations are forward only and additive; a rename or removal ships as expand then contract (kitchen skill, Migrations). A destructive one (drop, rename, type change, `DELETE`/`TRUNCATE`/`UPDATE`, new `NOT NULL` without a default) merges only with the operator's `destructive-migration` label | CI `gates` job runs `scripts/check-migrations.mjs` from `main` over the PR's `drizzle/` changes; editing or deleting a merged migration, snapshot or journal entry always fails |
| Every Vercel deployment's database is migrated before its code serves requests, and a failed migration fails the deploy so the previous deployment keeps serving; local and CI builds never touch a deployed database | `npm run build` runs `scripts/migrate-deployment.mjs` first; `scripts/migrate-deployment.test.mjs` covers which builds migrate and that a failure exits non-zero |
| No dependency with a known critical advisory, unless it is accepted in `scripts/audit-allowlist.json` with its GHSA id, a reason and an expiry at most 90 days out (expired entries fail; the allowlist is a gate, so accepting one needs the operator's label) | CI `check` job runs `scripts/check-advisories.mjs` from `main` over `npm audit --json` |
| A failing check is never re-run until it passes: a flaky test or journey gets its root cause fixed and a new commit (PR #2's run 49507223330 and PR #99's run 52259860700 were both re-run to green) | CI `check` and `verify` fail on any re-run attempt of a PR's run (`github.run_attempt > 1`), naming the fix |
| Commits and pushes are checked early | `.githooks/pre-commit` (`npm run check`), `.githooks/pre-push` (`verify run all`); CI reruns both, so skipping them gains nothing |

## Judgment calls (no check can enforce these)

- Enforce rules on the code, in lint, types, tests and CI. Hooks give feedback; they aren't a security boundary. Don't add hooks that parse or police shell commands.

- Parallel agents never share files: a builder keeps its PR body and logs in its own worktree's `.verify/`, and a verifier works in a worktree of its own, never the builder's (written into `.claude/agents/builder.md` and `verifier.md`). Mistake: builders writing `pr-body.md` in a shared scratchpad overwrote each other's PR bodies, and a verifier run inside a builder's worktree mixed its servers and evidence with the builder's.

- Fix the root cause. A guard or retry around a symptom is not a fix.
- Tests check behaviour users can observe, not internals. Delete a test that can't fail.
- Don't block on the operator for reversible decisions: decide and note it in the PR. Ask only for one-way doors.
