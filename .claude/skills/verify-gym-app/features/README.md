# Feature map

Every user-facing feature, from the user's point of view. One file per feature.

| Feature | File | Journeys |
|---|---|---|
| Home and navigation | [home-navigation.md](home-navigation.md) | `home-navigation` |
| Staff accounts (staff sign-in, setup links, the first-staff command, staff-only pages and actions) | [staff-accounts.md](staff-accounts.md) | `staff-accounts`, `staff-only` |
| Members list | [members-list.md](members-list.md) | `members-list` |
| Sign up (the only way a member comes to exist) | [sign-up.md](sign-up.md) | `sign-up` |
| Member details | [member-details.md](member-details.md) | `member-details` |
| Membership changes (start, switch plan, end with a last day) | [membership.md](membership.md) | `membership` |
| Class types | [class-types.md](class-types.md) | `class-types` |
| Sessions (schedule and edit) | [sessions.md](sessions.md) | `sessions` |
| Class packs | [class-packs.md](class-packs.md) | `class-packs` |
| Bookings (book, cancel a booking, cancel a session) | [bookings.md](bookings.md) | `bookings` |
| Waitlist and promotion | [waitlist.md](waitlist.md) | `waitlist` |
| Demo data | [demo-data.md](demo-data.md) | `demo-data` |
| Member portal (sign in, sign out, who is signed in) | [member-portal.md](member-portal.md) | `member-portal` |
| Sign-in limits (password guessing, member and staff sign-in) | [sign-in-limits.md](sign-in-limits.md) | `sign-in-limits` |
| Member portal schedule (book, join a waitlist) | [portal-schedule.md](portal-schedule.md) | `portal-schedule` |
| Member portal my bookings (cancel, leave a waitlist) | [portal-bookings.md](portal-bookings.md) | `portal-bookings` |
| Member portal membership and class packs | [portal-membership.md](portal-membership.md) | `portal-membership` |

Members come to exist only by signing up in the portal, so journeys create them with `scripts/journeys/lib/members.mjs`: they sign up, then staff start a membership or sell a class pack from the member's page. Where a map file says "adds" or "staff add" a member, that is what happens.

Every staff page needs a signed-in staff account, so every journey starts with `signInAsStaff` from `scripts/journeys/lib/staff.mjs`: it runs `npm run create-first-staff` against the run's database, sets the password through the setup link, and signs in at `/sign-in`.
