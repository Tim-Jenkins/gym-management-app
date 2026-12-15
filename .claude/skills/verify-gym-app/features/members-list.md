# Members list

The table of the gym's members on `/members`, newest first.

## Sub-features
- Empty state ("No members yet") when the gym has no members.
- Table labelled "Members": name, email, plan (Monthly or Annual), join date.
- Newest member first. The list survives a reload because it is stored on disk.

## How to get to it (user POV)
Main nav, then Members.

## Driving it with Playwright
Journey `members-list`: checks the empty state when the data dir is empty, adds two members through the form, reloads, and checks the newest is first with the right plan labels.

## Gotchas
- The empty state is checked only when no earlier journey in the same run has added members. Run `npm run verify -- run members-list` alone to see it.
