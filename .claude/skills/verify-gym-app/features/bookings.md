# Bookings

A "Bookings" section on each session's page (`/sessions/<id>`), below the edit form: how many are booked, a form to book a member, a "Cancel session" button, and a table of the session's bookings. Staff do all of this here; members book through the member portal with the same operations (see [portal-schedule.md](portal-schedule.md), ADR 0002).

## Sub-features
- Booked count (`data-testid="booked-count"`): "<Booked> of <capacity> booked". Only Booked bookings count; Cancelled and Late-cancelled ones free their spot.
- Book (form "Book member"): "Member" select (all members, by name) and a "Book" button. With no member chosen: "Choose a member to book".
  - A member whose membership is active on the session's start date is booked on it: "Booked <name> on their membership." Their credits don't change.
  - Otherwise one credit is taken from their oldest pack with credits left (by `class-packs`' `spendCredit`): "Booked <name> using 1 credit."
  - Neither: "<name> has no active membership and no credits left, so they can't be booked."
  - Refused, checked in this order: session cancelled ("This session is cancelled, so no one can be booked into it."), session started ("This session has started, so no one can be booked into it."), member already Booked ("<name> is already booked into this session."), session full ("This session is full."), then the entitlement.
- Bookings table "Bookings", rows `data-testid="booking-row"`: member, entitlement (`booking-entitlement`: "Membership", "1 credit used", "Credit returned" or "Credit forfeited"), status (`booking-status`: Booked, Cancelled, Late-cancelled) and a "Cancel booking" button on Booked rows. Empty state `data-testid="bookings-empty"`.
- Cancel a booking: more than 12 hours before the start the booking becomes Cancelled and a credit goes back to the pack it came from; from exactly 12 hours before the start onwards it becomes Late-cancelled and the credit is forfeited. A membership booking just loses the spot. Either way the spot is free again.
- Cancel session (form "Cancel session"): marks the session cancelled (see [sessions.md](sessions.md)), turns every Booked booking into Cancelled and returns each credit used, whatever the cutoff. Bookings already Cancelled or Late-cancelled are left alone, so nothing is refunded twice. Refused once the session has started or when it is already cancelled.
- Once a session is cancelled or has started, the form and the Cancel session button are replaced by `data-testid="booking-closed"`; a form loaded earlier is refused by the server with the same message.
- The member's credit balance on `/members/<id>` (class packs section) reflects every spend and refund.

## How to get to it (user POV)
Main nav, then Sessions, then "Edit" on a row. The Bookings section is below the edit form.

## Driving it with Playwright
Journey `bookings`: adds Spin, Mia (monthly membership from today, plus a 1-credit pack), Carl (2 credits), Dan (1 credit) and Nell (nothing); schedules a session in 2 days (capacity 2), one about 2 hours ahead (inside the cutoff) and one starting at the next minute at least 40 seconds away, whose page it keeps open in a second tab. On the 2-day session it books Mia (membership), refuses Nell (no entitlement) and Mia again (already booked), books Carl (credit), refuses Dan (full), checks stored entitlements and every balance, proves capacity 1 and a start change are refused, cancels Carl (Cancelled, credit back, spot reused by Dan). On the 2-hour session it books and cancels Carl and Mia (both Late-cancelled, Carl's credit forfeited) and proves the start can't move. It raises the 2-day session's capacity, books Carl again, opens a stale tab, cancels the session and checks every booking Cancelled, the credits back (Carl's pack used exactly 1, the forfeited one), the schedule showing "Cancelled", and the stale tab's Book and Cancel session refused. Finally it waits for the soon session to start and proves its stale booking form is refused.

## Gotchas
- The cutoff is in `cancellationStatus` in `src/features/bookings/model.ts`: a cancellation at exactly 12 hours before the start counts as after the cutoff (Late-cancelled). `model.test.ts` pins both sides with an injected "now"; the journey can only show "well before" and "well after".
- The journey waits in real time (up to ~40 seconds after its other steps) for the soon session to start, for the same reason as the sessions journey: no clock control or seeding.
- A booking stores which entitlement it used (`{ kind: "membership" }` or `{ kind: "credit", packId }`), never a balance; class packs own credits.
- Booking, cancelling a booking, cancelling a session and editing a session run one at a time through a promise queue in `src/features/bookings/server/repository.ts`, so the capacity check, the already-booked check and session edits can't race each other in one server process. Sessions has its own write queue for `sessions.json` (scheduling isn't a bookings operation). Not enough for several servers sharing a data dir.
- Membership is checked against the session's start date, so a membership that starts before the session covers it even if it hasn't started yet today, and one with a last day stops covering sessions after it. The member is re-read inside the bookings queue when the entitlement is claimed (see [membership.md](membership.md)).
- Both cancel paths go through `freeSpots` in `src/features/bookings/server/operations.ts`, which promotes from the waitlist after freeing spots (see [waitlist.md](waitlist.md)).
