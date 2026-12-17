# Member portal (shell)

The part of the app a member uses, under `/portal` (see `CONTEXT.md` and `docs/adr/0002-members-use-a-member-portal.md`). This file covers the shell: sign in by picking who you are, a signed-in home, switch member and sign out. The schedule is in [portal-schedule.md](portal-schedule.md), my bookings in [portal-bookings.md](portal-bookings.md), membership and class packs in [portal-membership.md](portal-membership.md). Laid out phone-first and installable to a home screen.

## Sub-features
- Sign-in list: `/portal` shows the heading "Who are you?" and a form of the same name with one button per member, sorted by name. On an empty gym it says "No members yet". No password.
- Signing in: pressing a member's button sets an `httpOnly` cookie `portal-member` (path `/portal`) holding the member's id and lands on `/portal/home`, which says "Signed in as <name>".
- Who is signed in is decided on the server: `currentMember()` / `requireMember()` in `src/features/member-portal/server/signed-in-member.ts` parse the cookie with zod and look the member up. A cookie that isn't a member id, or names a member who doesn't exist, counts as signed out. Portal code never takes a member id from the client except the choice on the sign-in list.
- Signed-out guard: every page under `src/app/(member-portal)/portal/(signed-in)/` sits under a layout that calls `requireMember()`, which redirects to `/portal`. Put new signed-in pages there.
- Nav (`navigation` named "Portal") on signed-in pages: links to the pages in `PORTAL_PAGES` (`src/features/member-portal/model.ts`: "Home", "Schedule", "My bookings", "Membership"; see [portal-schedule.md](portal-schedule.md), [portal-bookings.md](portal-bookings.md) and [portal-membership.md](portal-membership.md)), "Switch member" (back to the list; choosing someone replaces the cookie) and a "Sign out" button (deletes the cookie, back to `/portal`).
- Its own root layout: no staff "Main" nav, its own stylesheet (`portal.css`, max 480px wide, 44px tap targets), and a web app manifest at `/portal/manifest.webmanifest` (`start_url` `/portal/home`, `scope` `/portal`, `display` `standalone`, icon `/icon.svg`) linked from every portal page.

## How to get to it (user POV)
Open `/` and follow "Member portal", or open `/portal`. Add members first through the staff portal (`/members`) or load demo data.

## Driving it with Playwright
Journey `member-portal` runs at a 390x844 phone viewport: a signed-out visit to `/portal/home` lands on the list (empty gym message); adds two members through the staff form; follows the Member portal door from `/`; checks the list, tap target height, no sideways scroll, no staff nav, and the manifest and its icon; signs in as Grace and checks the home text and the `httpOnly` cookie holds her stored id; reloads; switches to Ada; signs out and checks the cookie is gone and `/portal/home` redirects; then sets an unknown member id and a non-id as the cookie and checks both count as signed out.

## Gotchas
- `/portal` and the staff pages use different root layouts, so moving between them is a full page load.
- The staff portal is still open to anyone (ADR 0002); the portal sign-in is for demos, not security.
