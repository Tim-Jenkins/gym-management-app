# Member portal: my bookings, cancel and leave a waitlist

`/portal/bookings` ("My bookings") in the member portal (see [member-portal.md](member-portal.md), `CONTEXT.md`, ADR 0002): a signed-in member sees and manages their own bookings and waitlist places. Same rules as staff: the portal wraps `cancelOwnBooking` and `leaveOwnWaitlistEntry` in `src/features/bookings/server/operations.ts`, which share the staff cancel and leave code (see [bookings.md](bookings.md) and [waitlist.md](waitlist.md)) and add the ownership check inside the same queued change.

## Sub-features
- Three sections, split by `memberBookings` in `src/features/bookings/model.ts`:
  - "Upcoming" (`data-testid="my-booking"`): the member's Booked bookings on sessions that haven't started and aren't cancelled, soonest first. Each shows class type, time, "Coach: <name>", how it was paid (`my-booking-paid`: "Membership" or "1 credit used") and a "Cancel booking" form. Empty: `my-bookings-empty` "No upcoming bookings."
  - "Waitlist" (`my-waitlist-place`): places still waiting on open sessions, soonest first, with `my-waitlist-position` "Position N on the waitlist" and a "Leave waitlist" form. Empty: `my-waitlist-empty`.
  - "Past and cancelled" (`past-booking`): every other booking of theirs (session started, or booking Cancelled or Late-cancelled), latest session first, with `past-booking-status` ("Booked", "Cancelled", "Late-cancelled") and `past-booking-paid` ("Membership", "1 credit used", "Credit returned", "Credit forfeited"). Empty: `past-bookings-empty`.
- Cancelling a booking: before the cutoff it cancels at once (a credit goes back to its pack). After the cutoff the first press changes nothing and shows an alert: "It's less than 12 hours before the session, so this is a late cancellation. You'll lose 1 credit." (credit) or "... so this will count as a late cancellation." (membership), with "Cancel anyway" and a "Keep booking" link. "Cancel anyway" sends `confirm=late`. Whether it is late is decided by the server clock inside the queued change (`memberCancellationRefusal`); `confirm=late` only means "I accept a late cancellation", so sent early it still cancels on time with a refund.
- A cancellation frees the spot and promotes the next member on the waitlist, exactly as when staff cancel.
- Leaving a waitlist marks the place "left"; nothing is refunded.
- Ownership: the forms send only a hidden `bookingId` / `entryId`; the member comes from `requireMember()`. A booking or waitlist entry belonging to someone else is refused ("You can only cancel your own bookings." / "You can only leave your own waitlist places.") and nothing changes. Other refusals: "This booking no longer exists.", "This booking is already cancelled.", "This session has started, so the booking can't be cancelled." (a form loaded before the start; members can't rewrite a past booking, unlike staff), "This waitlist place no longer exists.", and the leave refusals for promoted, removed, cleared and already left.
- On success the page refreshes and the item moves section; on a refusal or the late warning it doesn't, so the message stays readable.
- Nav: "My bookings" in `PORTAL_PAGES`.

## How to get to it (user POV)
Sign in at `/portal`, then "My bookings" in the nav. Bookings come from the schedule or from staff.

## Driving it with Playwright
Journey `portal-bookings` at 390x844: staff add Spin, Ada, Nell and Bob (membership) and Grace (3 credits), sessions Lou (2 hours away, inside the cutoff), Kim (capacity 1), Ivy and Joy (capacity 1), book Grace into Lou, Kim and Ivy, Ada into Lou, Bob into Joy, and put Ada then Nell on Kim's and Joy's waitlists. Grace follows the nav link, sees three upcoming bookings in order, empty waitlist and past sections, tap height, no sideways scroll and no other names. She cancels Kim before the cutoff: it moves to past as Cancelled / Credit returned, her balance goes back to 1, and the staff session page shows Ada promoted and Nell first in line. She cancels Lou: warned about losing a credit, nothing stored until "Cancel anyway", then Late-cancelled / Credit forfeited and her balance stays 1; a stale tab's cancel is refused as already cancelled. With Ada's booking id (and `confirm=late`) slipped into her Ivy form she is refused and nothing changes. Staff then schedule Sam a minute ahead and book Ada. Ada sees Sam, Lou and her promoted Kim booking, and Joy at position 1; her late cancel on a membership warns without a credit, "Keep booking" keeps it, then she confirms. With Nell's entry id slipped into her Joy form she is refused; then she leaves Joy and staff see Nell alone. Nell sees position 1 on both waitlists. After Sam starts, a tab Ada opened earlier is refused when she cancels Sam, which stays Booked, and her past shows Lou (Late-cancelled) and Sam (Booked).

## Gotchas
- The journey waits in real time for Sam's session to start (up to about two minutes).
- Lou is scheduled 2 hours ahead, so it is always inside the 12-hour cutoff whatever time the journey runs.
- `member-portal/model.ts` and the client forms import only types from `@/features/bookings`; `BookingsPage.tsx` (a server component) calls `memberBookings`.
