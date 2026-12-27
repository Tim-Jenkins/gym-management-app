# Demo data

A one-click way to fill an empty gym with made-up data for a demo, offered on the home page `/`.

## Sub-features
- Offer: while the gym has no members, class types or sessions, the home page shows a form labelled "Load demo data" with a "Load demo data" button. Once any of those exist, the form isn't shown.
- Load: adds 5 class types (Spin, Yoga, HIIT, Pilates with capacity 8, Boxing), 12 members at `@example.com` (monthly, annual, no membership, and two memberships that start in the future), Ben Hartley's monthly membership ended with a last day 7 days after the load, and sessions from a weekly timetable (4 coaches): the past 7 days (12 sessions) and the next 14 days starting tomorrow (24), plus one HIIT session starting on the quarter hour 2 to 2¼ hours after the load. Each session takes its class type's default duration and capacity. Timetable days and times are in the studio's time zone (`STUDIO_TIME_ZONE`), so every session but the HIIT one starts at a timetable time there (07:00, 09:00, 10:00, 10:30, 12:15, 18:00, 18:30 or 19:00) whatever the server's `TZ`; the journey checks this. Shows "Loaded 12 members, 5 class types and 37 sessions."
- Activity, all dated relative to the load time and obeying the domain rules:
  - Class packs: Elena Rossi 20 credits and Isla MacLeod 5 (no membership), Hugo Almeida 10 (his membership starts in 5 days). Isla's pack is booked down to 1 credit left.
  - Bookings: every 4th session per member in a rotating pattern, past and upcoming, paid by membership when it covers the session date (start date and last day respected), otherwise by a credit from the member's pack, otherwise skipped. Some past bookings are Cancelled (before the cutoff, credit returned) or Late-cancelled (2 hours before, credit forfeited). Each pack's credits used equals its Booked plus Late-cancelled credit bookings.
  - The soon HIIT session has 5 bookings, so cancelling one is late.
  - The first smallest-capacity session at least 2 days ahead (a Pilates) is full, with 2 entitled members waiting, so cancelling a booking promotes the first.

- Refusal: if the gym got data between showing the page and pressing the button, nothing is loaded and an alert says "The gym already has data, so demo data wasn't loaded." The emptiness check and the load run one at a time on the server, so two tabs pressing the button at once load it exactly once and the other tab is refused.
- Class types, members, upcoming sessions and the last day go through each feature's own functions (`addClassType`, `addMember`, `addSession`, `changeMembershipLastDay`), so the usual checks apply.
- Past sessions, bookings, waitlist entries and class packs can't go through the booking rules (past sessions have already started), so `demoActivity` in `model.ts` builds them as records and the loader stores them with each feature's narrow seed export (`storeSeedSessions`, `storeSeedClassPacks`, `storeSeedBookings`), which parses them and appends inside that feature's write queue. `activity.test.ts` checks the records against the domain rules at 42 load times across a week.

## How to get to it (user POV)
Open `/` on an empty gym (for example `DEV_DATA_DIR=.demo-data npm run dev`, which starts a fresh local database).

## Driving it with Playwright
Journey `demo-data`: checks the offer on an empty gym, presses it in two tabs at once and expects one load and one refusal, checks the stored counts and shape (unique emails, plan mix, a week of past and two weeks of upcoming sessions using stored class types) and the activity (most members with upcoming bookings, past bookings with cancellations, capacity, membership and credit entitlements, credits used, a full session with a waitlist, a pack with 1 credit left, a last day within the week, a booked session inside the 12-hour cutoff), checks the Members, Class types and Sessions pages show it all, signs a newcomer up in the member portal (demo members can't sign in until #67 gives them accounts) and checks `/portal/schedule` shows the full session as "Full, 2 waiting", the soon HIIT session first, and no places of their own, then cancels a booking on the full session (staff) and sees the first waiting member promoted, sees the nearly-used-up pack and the "Active until" membership on member pages, then reloads `/` and checks the offer is gone.

## Gotchas
- Demo members are created directly (`addMember`), without accounts, so they can't sign in to the portal yet; #67 gives them accounts with one demo password.
- Whether the two-tab press really overlaps depends on timing, so the journey can't always catch a double load. `src/features/demo-data/server/load.test.ts` covers it every time by running two loads concurrently in-process.
- Session times are local wall-clock times on the server, like sessions scheduled through the form.
- Membership start dates and the last day are whole calendar days from the load's studio date (`studioDateInDays`), not multiples of 24 hours, so a load near midnight on a daylight-saving change day still gets the right dates. `model.test.ts` pins this in Australia/Melbourne and America/Los_Angeles.
- Members all get today's `joinedAt`, because they're added through `addMember`, so their past bookings predate their joining date. No rule reads `joinedAt`.
- A booking staff make into a demo session while the load is still running isn't seen by `demoActivity`, so it could push that session over capacity. The load takes well under a second; this is accepted for demo data.
- A member added by staff while demo data loads must survive the load: members and class types queue their own writes, and `load.test.ts` adds members mid-load to prove it.
