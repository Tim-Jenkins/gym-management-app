# Demo data

A one-click way to fill an empty gym with made-up data for a demo, offered on the home page `/`.

## Sub-features
- Offer: while the gym has no members, class types or sessions, the home page shows a form labelled "Load demo data" with a "Load demo data" button. Once any of those exist, the form isn't shown.
- Load: adds 5 class types (Spin, Yoga, HIIT, Pilates, Boxing), 12 members at `@example.com` (monthly, annual, no membership, and two memberships that start in the future), and sessions for the next 14 days from a weekly timetable (4 coaches), starting tomorrow. Each session takes its class type's default duration and capacity. Shows "Loaded 12 members, 5 class types and 24 sessions." (12 timetable slots a week, two weeks).
- Refusal: if the gym got data between showing the page and pressing the button, nothing is loaded and an alert says "The gym already has data, so demo data wasn't loaded."
- Goes through each feature's own `add*` repository function, so the usual checks (duplicate names and emails) apply.
- No bookings, waitlists or class packs are created.

## How to get to it (user POV)
Open `/` on an empty data directory (for example `DATA_DIR=.demo-data npm run dev`).

## Driving it with Playwright
Journey `demo-data`: checks the offer on an empty gym, loads, checks the stored counts and shape (unique emails, plan mix, every session in the future and using a stored class type), checks the Members, Class types and Sessions pages show it all, then reloads `/` and checks the offer is gone.

## Gotchas
- Session times are local wall-clock times on the server, like sessions scheduled through the form.
- Members all get today's `joinedAt`, because they're added through `addMember`.
