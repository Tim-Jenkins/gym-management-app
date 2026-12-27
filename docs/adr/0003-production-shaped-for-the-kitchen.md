---
status: accepted
amends: 0002
---

# The app becomes production-shaped, to prove the kitchen on production work

The gym app is the kitchen's test bed, not a product with real customers. We are giving it what a production app has (a real database, migrations, real sign-in, deploys, monitoring and tested restores) so the kitchen has to carry work through the parts that `git revert` can't undo. Where real use would need a component anyway, we use the real one, not a mock, so a real product stays possible later without rework.

## Decisions

- **In scope:** deployed environments, Postgres, schema migrations, real sign-in with roles, minimal observability, and tested restores. **Out:** several gyms or sites, payments, email and notifications, and privacy compliance.
- **Hosting:** Vercel with Neon Postgres, starting on the free plans. There are two environments: a preview per PR, with its own copy of the production database, and production. Previews are the staging check; there is no separate staging.
- **Database access:** Drizzle. A repository's `change()` becomes a database transaction and its `Writer` the transaction handle. Migrations are plain SQL files in the repo. No data is carried over: Postgres starts empty.
- **Migrations:** forward only, with no down migrations. A rename or removal ships as expand then contract, in separate PRs. A CI check reads each migration: additive changes follow the normal merge rules, and destructive ones (drop, rename, type change, deleting data) need the operator's label. Before a destructive migration runs, the pipeline sets a Neon restore point and runs the migration on a copy of production data first. The aim is to replace the label with sampling once this has proven itself.
- **Deploys:** merging to main deploys to production. A smoke journey, a health check that includes the database, and a check for new Sentry errors run against it; a failure rolls back to the previous deployment and files an incident.
- **Sign-in:** Better Auth, core email and password only, with no plugins and a pinned, patched version. Every server action checks the signed-in account and its role itself. CI fails on known critical dependency advisories.
- **Accounts:** signing up in the member portal is the only way a member comes to exist; staff no longer add members. Staff accounts are separate: existing staff create one and hand over a single-use setup link that expires, and the first staff account and its setup link come from a one-off command run with the production database secret. Staff are not members.
- **Demo features:** the pick-your-name sign-in is removed. Loading demo data becomes a staff-only action on an empty gym, and the demo member accounts share one demo password shown to staff after loading.
- **Studio time zone:** an environment setting (`STUDIO_TIME_ZONE`), not the server's time zone, because Vercel runs in UTC. The studio has one site.
- **Observability:** Sentry for errors, plus Vercel's logs.
- **Restore drills:** once when production goes live, then whenever 5 migrations have landed or 90 days have passed since the last good drill: restore to a new Neon copy, check it, run a read-only journey and delete it.

## Considered options

- **A real product with real customers.** Rejected for now: real money and personal data bring compliance and support that test nothing about the kitchen.
- **AWS (App Runner or Amplify with RDS).** Rejected: about three to five times the cost, with no built-in previews or database copies per PR, and far more infrastructure for the kitchen to own.
- **Clerk for sign-in.** Rejected: accounts would live outside our database, journeys would need its test mode, and being hosted did not spare it critical advisories in its Next.js SDK.
- **Linking a sign-up to a member staff created.** Rejected: without email verification, anyone who signs up first with someone's email takes over their member record.

## Consequences

- Previews copy production data, and every demo member shares one password. Both are acceptable only while the gym holds demo data. If real member data ever arrives, previews need scrubbed copies and the demo password goes.
- Changing `STUDIO_TIME_ZONE` reinterprets nothing stored, so session times would shift on screen. Change it only on an empty gym.
- The repo stays public, so branch protection and CI minutes stay free. Nothing secret lives in it: database URLs, the auth secret, Sentry keys and the demo password are Vercel or GitHub secrets.
- Accounts can be created without proving the email is theirs. That is accepted until email is in scope.
- Creating the Vercel, Neon and Sentry accounts and adding secrets are one-way doors outside the repo. The operator does them.
- The migration check, the dependency check, the restore drill and running journeys against a deployed preview all change gates, so each needs the operator's label once.
