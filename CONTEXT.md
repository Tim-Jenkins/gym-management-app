# Gym management

Running a boutique fitness studio: who the members are, which classes are on, and who is booked into them. Staff run it from the front desk; members manage their own bookings.

## Language

### People

**Staff**:
A person working at the studio who uses the staff portal. Staff can act on any member's behalf. Staff are not members: a coach who also takes classes has a separate member account with a different email.
_Avoid_: User, admin, operator

**Member**:
A person who signed up with the studio and can be booked into sessions. A member manages their own bookings through the member portal. Staff never create members; they act on members who exist.
_Avoid_: Customer, client, user, athlete

**Account**:
A person's sign-in identity: an email and a password. An account is either a member's or a staff account, never both, and an email belongs to at most one account. A member account is created when they sign up; a staff account is created by existing staff. A member's email is their account's email, and it doesn't change after signing up.
_Avoid_: User, login, profile

**Setup link**:
A single-use link that expires, which a person new to the staff uses to set their password. Existing staff create the link when they create the staff account. The first staff account, and its setup link, come from a one-off command outside the app.
_Avoid_: Invite, activation link

**Signing up**:
Creating an account and its member together through the member portal. The only way a member comes to exist.
_Avoid_: Registering, onboarding

**Staff portal**:
The part of the app staff use to run the studio: members, class types, sessions and everyone's bookings. Only someone signed in with a staff account can use it, including adding and removing staff accounts.
_Avoid_: Admin, back office, dashboard

**Member portal**:
The part of the app a member uses to manage their own bookings and see their membership.
_Avoid_: Member app, customer portal, self-service

### Schedule

**Studio time zone**:
The one time zone the studio runs in. Session times are shown and entered in it, and a session's date, today, a start date and a last day are all calendar dates in it.
_Avoid_: Server time, local time, UTC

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
An arrangement that entitles a member to be booked into unlimited sessions from its start date until its last day, if it has one. A member has at most one, and may have none.
_Avoid_: Subscription, contract

**Last day**:
The final date a membership covers. A membership has none until it is ended. Like the start date, it is a calendar date in the studio's time zone: a session is covered when the date it starts on, in that zone, falls between them.
_Avoid_: End date, expiry date

**Ending a membership**:
Setting its last day, today or later. Every booking the membership paid for on a session after the last day becomes Cancelled at that moment, so the spots free up for others. Bookings paid with credits are untouched. Until the last day passes it can be moved or removed; moving it earlier cancels more bookings by the same rule, and cancelled bookings are never restored.
_Avoid_: Cancelling a membership, expiring a membership

**Membership plan**:
The kind of membership: monthly or annual.
_Avoid_: Tier, package

**Class pack**:
A fixed number of credits a member buys in the member portal, or staff sell to them. Nothing is paid for.
_Avoid_: Bundle, pass, punch card, package

**Credit**:
One unit of a class pack. A booking uses one credit when the member has no active membership. Credits are prepaid and never expire.
_Avoid_: Token, point, visit

### Bookings

**Booking**:
A member's claim on one spot in one session. It is Booked, Cancelled or Late-cancelled. To **book** is to create one.
_Avoid_: Reservation, enrollment, sign-up, registration

**Cutoff**:
The moment 12 hours before a session starts. Cancelling a booking before the cutoff refunds its credit; cancelling after it forfeits the credit.
_Avoid_: Cancellation window, deadline

**Cancelling a booking**:
A member, or staff on their behalf, withdrawing the member from one session. Only possible before the session starts. It makes the booking Cancelled or Late-cancelled depending on the cutoff.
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

**Leaving a waitlist**:
A member, or staff on their behalf, taking the member off a session's waitlist before they are promoted. Nothing is refunded, because waiting uses no credit.
_Avoid_: Cancelling a waitlist entry, unwaitlisting

**Promotion**:
Moving the first member on a session's waitlist into a Booked booking when a spot frees up before the session starts. Their entitlement is checked at that moment; a member without one is removed from the waitlist and the next is tried.
_Avoid_: Auto-book, upgrade
