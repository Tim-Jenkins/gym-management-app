---
status: accepted
supersedes: 0001
amended_by: 0003
---

# Members use a member portal in the same app as the staff portal

ADR 0003 replaces this decision's sign-in: members and staff now sign in with an email and password, and the staff portal is no longer open.

Members now manage their own bookings and membership through a member portal: booking, cancelling a booking, joining and leaving a waitlist, starting, switching and ending a membership, and buying class packs. Nothing is paid for. Both portals use one set of rules; the only difference is who they can act for. A member can act only for themselves, and staff can act for any member.

The member portal is a mobile-first web app (installable to the home screen) under `/portal`, served by the same Next.js server as the staff portal. A member signs in by choosing who they are from a list, with no password. The server always takes the member from the signed-in identity and never from an id the client sends, so "only your own bookings" is enforced even though signing in is not real. The staff portal still has no sign-in.

## Considered options

- **A second server for the member portal.** Rejected: both servers would write the same JSON collection files with no coordination, the domain rules would have to move into a shared package, and `verify` would have to orchestrate two apps.
- **A native mobile app.** Rejected for now: Playwright can't drive it, so the kitchen's proof-on-the-running-app loop would need a second verification stack. If native is wanted later, it becomes a client of an HTTP API over the same features, and the rules stay where they are.
- **Real credentials or an auth provider.** Rejected: this is for demos, and the effort belongs in the booking rules.

## Consequences

- The open staff portal is a known gap: anyone who reaches `/members` acts as staff. If the app ever goes beyond demos, the fix is staff sign-in, not splitting servers.
- Member-portal code must not reach staff-only UI; this needs an enforcing lint rule, not a convention.
