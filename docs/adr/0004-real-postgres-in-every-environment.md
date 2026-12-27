---
status: accepted
amends: 0003
---

# Every environment runs real Postgres, and a change locks the tables it owns

ADR 0003 moved storage to Postgres through Drizzle. This records how each environment gets its database, how a store's `change()` keeps the no-lost-updates rule on a real database, and how migrations run.

## Decisions

- **One driver everywhere.** The app talks to Postgres with `pg` (node-postgres) over `DATABASE_URL`, in production (Neon's pooled URL) and everywhere else. There is no second code path for tests.
- **A real Postgres server per environment, from the `embedded-postgres` binaries** (a dev dependency; no Docker, service or secret needed, so CI works as it is):
  - `npm run dev`: a persistent server in `.data/postgres`, or `DATABASE_URL` when it is set.
  - `npm run verify`: a throwaway server per run in `.verify/runs/<id>/postgres` on a free port, so parallel runs never share one. The harness empties every table before each journey and reads tables for `evidence.readData` itself.
  - Unit tests: one throwaway server per `vitest` run, a migrated template database, and a database per test file copied from it, emptied before each test.
- **A change is a transaction that locks the tables its store owns** with `LOCK TABLE … IN SHARE ROW EXCLUSIVE MODE`, taken at the start of the change in name order. This is the JSON store's per-collection queue moved into the database: changes to the same table run one at a time across every server and connection, while reads and foreign-key checks carry on. The isolation level stays READ COMMITTED: once the lock is held, every read sees the latest committed rows. A change started inside another change (a booking spending a credit) joins the outer transaction, so the whole operation commits or rolls back together.
- **Writes are row by row.** The `Writer` remembers what its change read and writes only the difference: new rows are inserted, changed rows updated with a plain `UPDATE`, missing rows deleted. A plain `UPDATE` that leaves keys alone takes a lock that foreign-key checks don't wait for; `INSERT … ON CONFLICT DO UPDATE` would block them and deadlock a booking against ending a membership.
- **Rows keep the order they were added** (a `seq` identity column), because the waitlist's order is the order members joined it.
- **Migrations** are plain SQL in `drizzle/`, written by `npm run db:generate` (drizzle-kit) from `src/lib/server/schema.ts`, with drizzle-kit's snapshot beside them. They apply forward only through Drizzle's migrator, under an advisory lock: by `npm run dev`, `verify` and the test setup for their own databases, and by `npm run db:migrate` (`DATABASE_URL_UNPOOLED`, else `DATABASE_URL`) for deployed ones. The app never migrates at startup, so cold starts can't race each other. A unit test fails when the schema and the latest snapshot disagree.

## Considered options

- **PGlite (Postgres in WebAssembly) in process.** Rejected: it has one connection, so every transaction runs one after another and a test of concurrent changes passes with or without the lock. It would also give tests a different driver from production, and the verify harness couldn't empty or read the database while the app held it, so the app would need a test-only route.
- **Serializable transactions with retries.** Rejected for now: every change would have to be safe to run twice, and a retry loop is more to get wrong than a lock that matches the old per-collection queue. Worth revisiting if one lock per table becomes a bottleneck.
- **A Neon branch per test run.** Rejected: it needs a secret and the network in CI, and is slow to create.
- **Docker or a CI service container.** Rejected: not every machine has Docker, and agents would need it running.

## Consequences

- `embedded-postgres` is large (about 60 MB on Linux, 300 MB on macOS) and pinned to Postgres 17, the same major version as Neon's default.
- One lock per table means two bookings for different sessions still queue behind each other. That is fine for one studio.
- Running `npm run db:migrate` as part of each deploy is part of the deploy work in ADR 0003, not done yet.
