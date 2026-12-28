---
name: verify-gym-app
description: "Drive the gym management web app the way a member of staff does and capture proof: launch an isolated instance, health-check it, run Playwright journeys, keep screenshots and result.json. Use before calling any change done, when reproducing a bug, or when a verifier checks someone else's work."
---

# Verify the gym app

You are proving behaviour on the real running app, not trusting a test or a summary. Never call a change done until the journeys covering it pass here.

## The one command

```sh
npm run verify -- run all              # every journey
npm run verify -- run sign-up          # one or more by name
npm run verify -- list                 # what exists
```

`run` launches its own instance, checks it, drives the journeys, and cleans up even on failure. Each journey starts with an empty gym (every table in the instance's database is emptied before it), so journeys never depend on each other's order. Exit code 0 means every named journey passed. Prefer it over the steps below.

The stop gate holds you to this: when `src/` has changed on your branch or in your working tree, each journey whose `covers` matches a changed file needs a passing run newer than the change. A changed file no journey covers (shared code such as `src/lib/`) needs every journey.

## Steps, when you need them separately

- **Launch:** `npm run verify -- launch`. Starts its own Postgres (`.verify/runs/<id>/postgres`, on a free port, migrated) and `next dev` on a free port with its own build dir, so several agents can verify in parallel. The app runs in `STUDIO_TIME_ZONE` from the environment, or `.env.development`'s default (Australia/Melbourne); set it (and `TZ=UTC`) on the command to prove time-zone behaviour, e.g. `TZ=UTC STUDIO_TIME_ZONE=America/Los_Angeles npm run verify -- run membership`. Ready means `/api/health` reports this instance's build id with the database reachable and `/members` has compiled. Prints the run id.
- **Doctor:** `npm run verify -- doctor [run-id]`. Read-only. Run it first, and again after any surprise. It fails if the process died, the database is unreachable or the port is serving a different instance.
- **Drive:** `npm run verify -- drive <journey> [run-id]`. Keeps the instance's current data, so you can build up state across scratch journeys.
- **Audit:** `npm run verify -- audit <base>`. Lists journey assertions removed or changed since `<base>`. The verifier runs it.
- **Cleanup:** `npm run verify -- cleanup [run-id|all]`. Kills only the process group it started, stops its Postgres, deletes run state, keeps evidence.

## Evidence

Each drive writes `.verify/evidence/<timestamp>-<journey>/`: numbered screenshots of each step plus `result.json` (status, error, notes, browser console errors). Any console error fails the journey. Link or attach this folder when you report or open a PR. Cleanup never deletes it.

Proof standards:
- Use the real user path: the form, the button, the link. Never call internal functions or write to the database to set up the state you want to check.
- Check the side effect as well as the screen: journeys read the instance's data through `evidence.readData(collection)`, which returns a table's rows in the shape of the feature's model (for example `members`, `class-packs`), in the order they were added.
- A journey that can't reach its precondition fails, and the reason goes under Gotchas in that feature's map file. Never weaken a journey to make it pass.

## Feature map

`features/README.md` lists every user-facing feature. Each feature file says what it is, how a user reaches it, which journey drives it, and its gotchas. When you change a feature, update its file and its journey in the same change. When you add a feature, add both. A change is covered only when every journey for the features it touches passes.

## Writing a journey

Add `scripts/journeys/<name>.mjs` exporting `{ description, covers, run({ page, baseUrl, databaseUrl, evidence }) }`. `covers` lists the `src/` files and folders (ending in `/`) whose changes this journey proves; the stop gate uses it to decide which journeys a change needs. Find elements by role, label and `data-testid`, never by coordinates or CSS position. Call `evidence.step(label)` after each meaningful state, and throw an `Error` with a specific message when an expectation fails. Copy the shape of `sign-up.mjs`, and create members through `journeys/lib/members.mjs` (they sign up in the portal; there is no other way). Every staff page needs a signed-in staff account: start with `await signInAsStaff({ page, baseUrl, databaseUrl })` from `journeys/lib/staff.mjs`, which runs `npm run create-first-staff` against the run's database (`databaseUrl`), sets the password through the setup link and signs in. Staff and member sessions use different cookies (`gym-staff.session_token` and `better-auth.session_token`), so a journey can be signed in as staff and as a member in the same browser.

## Setup on a new machine

`npm install`, then `npx playwright install chromium`. To use an existing Chrome instead, set `CHROME_PATH`.
