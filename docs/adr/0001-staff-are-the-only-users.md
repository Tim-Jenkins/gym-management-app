---
status: superseded by ADR-0002
---

# Staff are the only users; members never sign in

Studio software like this usually has a member app for self-booking, but here every action (booking, cancelling, joining a waitlist) is taken by staff on a member's behalf, and members have no login. We chose this so the work goes into the booking rules (entitlements, cutoff, waitlist promotion), which exercise the kitchen better than authentication and per-user permissions would.

## Consequences

Adding member sign-in later touches every feature: each action would need an actor, and rules like "members may only cancel their own bookings" would appear for the first time. Don't add a member-facing route without revisiting this decision.
