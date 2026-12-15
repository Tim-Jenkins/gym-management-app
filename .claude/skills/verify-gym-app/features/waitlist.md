# Waitlist and promotion

Part of the "Bookings" section on each session's page (`/sessions/<id>`), below the bookings table: a "Waitlist" heading, a form to add a member, the members waiting in order, and anyone removed for having no entitlement. Code lives in `src/features/bookings/` (the waitlist shares the bookings write queue and entitlement claiming, so it isn't a separate feature).

## Sub-features
- Add to waitlist (form "Add to waitlist"): "Member" select and an "Add to waitlist" button, shown while the session is open (not cancelled, not started). With no member chosen: "Choose a member to add to the waitlist". Success: "Added <name> to the waitlist at position <n>."
  - Refused, in this order: session cancelled, session started (same messages as booking), member already Booked ("<name> is already booked into this session."), session not full ("This session has a free spot, so book <name> instead."), member already waiting ("<name> is already on the waitlist.").
  - Joining uses no credit and creates no booking. A member who was promoted or removed may join again.
- Waitlist list (`aria-labelledby="waitlist-heading"`), items `data-testid="waitlist-entry"`: "<position>. <name>" in the order they joined. Empty: `data-testid="waitlist-empty"` "No one is waiting."
- Removed list ("Removed from the waitlist"), items `data-testid="waitlist-removed"`: "<name>: no active membership or credits when a spot opened".
- Promotion: when a spot frees up on an open session, the first member waiting is booked on their entitlement at that moment (membership active on the session's start date, else one credit from their oldest pack with credits). A member with neither is marked `removed-no-entitlement` and the next is tried, until the spots are full or no one is waiting.
  - Cancelling a booking (before or after the cutoff) promotes.
  - Raising capacity promotes one member per new spot.
  - No promotion once the session has started (a cancelled booking just frees the spot).
  - Cancelling a session marks everyone waiting `cleared`; no one is promoted.
- A promoted booking is an ordinary booking: cancelling it after the cutoff makes it Late-cancelled and forfeits its credit.

## How to get to it (user POV)
Main nav, then Sessions, then "Edit" on a row. The Waitlist is at the bottom of the Bookings section.

## Driving it with Playwright
Journey `waitlist`: adds Spin and Mia, Pam (memberships), Carl (2 credits), Dan, Ola (1 credit each) and Nell (nothing). A session starting at the next minute at least 50 seconds away (capacity 1) gets Mia booked and Pam waiting. On a session in 2 days (capacity 1) it refuses Carl while there's a free spot, books Mia, refuses Mia (booked), waitlists Dan, Nell, Carl in order, refuses Dan again and checks no credits moved. Dan then spends his credit elsewhere and Nell buys one; cancelling Mia removes Dan (no entitlement, shown) and promotes Nell on a credit. Ola and Pam join; capacity 1 to 2 promotes only Carl, 2 to 5 promotes Ola and Pam, saving 6 promotes no one. With capacity back at 4 and Mia and Dan waiting, cancelling the session clears the waitlist and returns every credit. On a session about 2 hours ahead (inside the cutoff) Carl is promoted when Mia late-cancels, then late-cancels himself and loses the credit. Finally it waits for the soon session to start, cancels Mia's booking there and proves Pam is still waiting, not booked.

## Gotchas
- Promotion runs in `promoteWaiting` in `src/features/bookings/server/operations.ts`, inside the same bookings queue turn as the change that freed the spot (`freeSpots` for cancels, `editSessionWithBookings` for capacity), so a concurrent book can't take the spot and a cancelled or started session never promotes. The pure loop is `promoteFromWaitlist` in `model.ts`, with the entitlement claim injected; `model.test.ts` covers ordering, skipping, N spots and none after start.
- Because promotion is atomic, an open session never has both a free spot and someone waiting, so booking doesn't need to check the waitlist.
- Waitlist entries are kept in `waitlist.json` with a status (`waiting`, `promoted`, `removed-no-entitlement`, `cleared`); join order is array order.
- Promotion saves the waitlist, then the bookings. If either save fails, the credits it claimed go back and the original waitlist is written again, so a member is never left "waiting" while Booked. As a second line, `promoteFromWaitlist` marks a waiting member who already holds a Booked booking on the session as promoted instead of booking them again (`model.test.ts` pins this).
