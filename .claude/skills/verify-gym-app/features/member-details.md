# Member details

A page per member at `/members/<id>`: name, email, membership, start date, last day (when set), status and join date (`member-joined`, e.g. "1 Jan 2027": the day they were added, in the studio's time zone, `STUDIO_TIME_ZONE`). The Membership section ([membership.md](membership.md)) and the class-packs section ([class-packs.md](class-packs.md)) sit below it.

## Sub-features
- Shows the membership plan, its start date, its last day when it has one, and status ("Active", "Active until <date>", "Starts <date>" or "Ended <date>").
- A member with no membership shows "No membership" and no start date.
- "All members" link back to the list. An unknown id renders Next's not-found page.

## How to get to it (user POV)
Main nav, then Members, then click the member's name in the table.

## Driving it with Playwright
Journey `member-details`: adds a member with an annual membership starting in 10 days, clicks their name, checks the URL holds the stored id and the page shows "Starts <date>" and joined today; goes back via "All members", adds a member with no membership and checks their page.

## Gotchas
- The not-found case isn't driven: a 404 response logs a browser console error, which fails a journey.
