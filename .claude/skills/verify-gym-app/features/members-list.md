# Members list

The table of the gym's members on `/members`, newest first.

## Sub-features
- Empty state ("No members yet") when the gym has no members, with no member count.
- Member count above the table ("1 member" or "<n> members", `data-testid="members-count"`) when the gym has members.
- Table labelled "Members": name (a link to the member's page), email, membership (Monthly, Annual or "No membership"), start date (e.g. "1 Jan 2027", blank with no membership), status, join date (`member-joined`, `yyyy-mm-dd`, the day they were added in the studio's time zone).
- Status (`data-testid="member-status"`): "Active" on and after the start date, "Starts <date>" before it, "No membership" without one. Dates are calendar days in the studio's time zone (the server's `TZ`).
- Members stored before memberships had start dates (a top-level `plan`, no `membership`) load as active from the day they joined.
- Newest member first. The list survives a reload because it is stored on disk.

## How to get to it (user POV)
Main nav, then Members.

## Driving it with Playwright
Journey `members-list`: checks the empty state and no count when the data dir is empty, adds a member with the default start date (today) and checks "1 member", adds a second with a 2020 start, reloads, and checks the newest is first with the right plan labels and "2 members" shows above the table. Then checks both are "Active" (today is the boundary), adds a member starting tomorrow ("Starts <date>") and one with no membership, and checks their cells, that all four joined today (local date) and stored data.

## Gotchas
- Relies on `run` giving each journey an empty gym. Driven with `drive` on an instance that already has members, it fails at the empty-state step.
- Legacy-record loading isn't driven here: journeys may only create data through the UI, so it is proven by the `StoredMember` tests in `src/features/members/model.test.ts`.
- "Starts tomorrow" is computed in local time by both the journey and the app (same machine, same zone); a run that straddles local midnight could see a flaky mismatch.
