# Members list

The table of the gym's members on `/members`, newest first.

## Sub-features
- Empty state ("No members yet") when the gym has no members, with no member count.
- Member count above the table ("1 member" or "<n> members", `data-testid="members-count"`) when the gym has members.
- Table labelled "Members": name, email, plan (Monthly or Annual), join date.
- Newest member first. The list survives a reload because it is stored on disk.

## How to get to it (user POV)
Main nav, then Members.

## Driving it with Playwright
Journey `members-list`: checks the empty state and no count when the data dir is empty, adds a member and checks "1 member", adds a second, reloads, and checks the newest is first with the right plan labels and "2 members" shows above the table.

## Gotchas
- Relies on `run` giving each journey an empty gym. Driven with `drive` on an instance that already has members, it fails at the empty-state step.
