# Member portal: schedule, book and join a waitlist

`/portal/schedule` in the member portal (see [member-portal.md](member-portal.md), `CONTEXT.md`, ADR 0002): a signed-in member sees upcoming sessions, books them and joins waitlists for full ones. One set of booking rules for both portals: the portal wraps the same `bookMember` and `joinWaitlist` operations staff use (see [bookings.md](bookings.md) and [waitlist.md](waitlist.md)).

## Sub-features
- List "Upcoming sessions": every session that hasn't started, by start time, one card each (`data-testid="schedule-session"`): class type (heading), start time, "Coach: <name>", availability (`schedule-availability`: "N spots left", "1 spot left", "Full, N waiting" or "Cancelled"), and the member's own place if any (`schedule-your-place`: "You're booked" or "You're on the waitlist, position N"). Empty: `schedule-empty` "No sessions coming up". No other member's name ever appears.
- What a card offers, spots left, how many wait and the member's own place come from `memberPlace` in `src/features/bookings/model.ts` (built on `spotRefusal` and `waitlistRefusal`): "Book" when a booking would pass the spot checks, "Join waitlist" when only the waitlist would, otherwise nothing. The entitlement is checked on submit, so a member with none is offered Book and refused.
- Book: membership if active on the session's date (from its start date to its last day, if it has one), else one credit. "You're booked in on your membership." / "You're booked in, using 1 credit."
- Join waitlist: "You're on the waitlist at position N." Uses no credit and needs no entitlement, as for staff.
- Refusals, written to the member: "This session has been cancelled, so it can't be booked.", "This session has started, so it can't be booked.", "You're already booked into this session.", "This session is full. You can join the waitlist instead.", "You have no active membership and no credits left, so you can't book.", "You're already on the waitlist.", "This session has a free spot, so you can book it instead.", "This session no longer exists."
- Who is booked comes only from `requireMember()` in the server action `submitScheduleChoice` (`src/features/member-portal/server/actions.ts`); the form sends just the choice (`book`/`waitlist`) and the bound session id. Member ids in form data are ignored.
- After an attempt the page refreshes so the card shows the new state, except when the session has left the schedule (started or gone), so the refusal stays readable.
- Bookings and waitlist entries made in either portal show in the other: staff see them on `/sessions/<id>`, members on their schedule.
- Nav: "Schedule" in the portal nav, from the `PORTAL_PAGES` list in `src/features/member-portal/model.ts` (add new portal pages there).

## How to get to it (user POV)
Sign in at `/portal`, then "Schedule" in the nav. Staff schedule sessions and members sign up first (or load demo data).

## Driving it with Playwright
Journey `portal-schedule` at 390x844: staff add Spin, Ada (membership), Grace (3 credits), Nell (nothing), Bob (membership), Lee (membership, 1 credit) and nine sessions, and book Bob into two capacity-1 sessions. Ada follows the Schedule link, checks order, card contents, tap height, no sideways scroll and no other names; books on her membership; a stale tab is refused as already booked; staff cancel a session and her stale Book is refused. Staff see her booking. Grace books with Nell's id slipped into the form as `memberId` and `member`: Grace is booked on a credit and Nell isn't. A staff booking for Grace shows in her schedule. A stale Book on a now-full session is refused and the card switches to Join waitlist; she joins, a stale second join is refused. A stale Join on a session that freed up is refused and she books it; her balance ends at 0. Nell is refused for no entitlement, joins a full session's waitlist, and staff see it. Lee (membership with a last day on Ivy's session date, 1 credit) books Ivy's session on her membership, a later one on her credit, and is refused a third. Finally a tab opened before a soon session started is refused as started, and the session leaves the list.

## Gotchas
- The journey waits in real time for the soon session to start (scheduled at the next minute at least 50 seconds ahead of the point it is created).
- `src/features/member-portal/model.ts` imports only types from `@/features/bookings` (the bookings index also re-exports server code); rules run in the server component `SchedulePage.tsx`.
- All tabs in a journey share the sign-in cookie, so a stale-tab refusal must happen before switching member.
