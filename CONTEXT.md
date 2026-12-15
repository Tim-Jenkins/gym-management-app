# Gym management

Running a boutique fitness studio from the front desk: who the members are, which classes are on, and who is booked into them.

## Language

### People

**Staff**:
A person working at the studio who uses the app. Staff are the only users; every action is taken by staff on a member's behalf.
_Avoid_: User, admin, operator

**Member**:
A person registered with the studio who can be booked into sessions. Members never use the app themselves.
_Avoid_: Customer, client, user, athlete

### Schedule

**Class type**:
A kind of class the studio runs, such as Spin or Yoga, with a default duration and capacity.
_Avoid_: Class, activity, program

**Session**:
One scheduled occurrence of a class type at a specific date and time, with its own coach and capacity. Sessions are what members are booked into.
_Avoid_: Class, event, slot, occurrence, instance

**Coach**:
The person leading a session, recorded by name on the session. The studio does not keep a list of coaches.
_Avoid_: Instructor, trainer, teacher

### Entitlements

**Entitlement**:
Whatever lets a member be booked into a session: an active membership, or an unused credit.
_Avoid_: Access, eligibility, subscription

**Membership**:
An arrangement that entitles a member to be booked into unlimited sessions from its start date. A member has at most one, and may have none.
_Avoid_: Subscription, contract

**Membership plan**:
The kind of membership: monthly or annual.
_Avoid_: Tier, package

**Class pack**:
A fixed number of credits that staff sell to a member.
_Avoid_: Bundle, pass, punch card, package

**Credit**:
One unit of a class pack. A booking uses one credit when the member has no active membership.
_Avoid_: Token, point, visit

### Bookings

**Booking**:
A member's claim on one spot in one session. It is Booked, Cancelled or Late-cancelled. To **book** is to create one.
_Avoid_: Reservation, enrollment, sign-up, registration

**Cutoff**:
The moment 12 hours before a session starts. Cancelling a booking before the cutoff refunds its credit; cancelling after it forfeits the credit.
_Avoid_: Cancellation window, deadline

**Cancelling a booking**:
Staff withdrawing one member from a session. It makes the booking Cancelled or Late-cancelled depending on the cutoff.
_Avoid_: "Cancel" on its own

**Late-cancelled**:
A booking cancelled after the cutoff. Its credit is forfeited.
_Avoid_: Late cancel fee, penalty

**Cancelling a session**:
Staff calling off a whole session. Every booking on it becomes Cancelled and any credit used goes back to its pack, whatever the cutoff.
_Avoid_: "Cancel" on its own, deleting a session

**Waitlist**:
The ordered list of members waiting for a spot in a full session. Being on it uses no credit.
_Avoid_: Queue, standby, reserve list

**Promotion**:
Moving the first member on a session's waitlist into a Booked booking when a spot frees up before the session starts. Their entitlement is checked at that moment; a member without one is removed from the waitlist and the next is tried.
_Avoid_: Auto-book, upgrade
