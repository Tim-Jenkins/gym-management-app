# Home and navigation

The landing page and the staff portal's main navigation bar on every staff page. Every staff page needs a signed-in staff account (see [staff-accounts.md](staff-accounts.md)); signed out, `/` sends you to `/sign-in`.

## Sub-features
- Home page with two doors (`navigation` named "Portals"): "Staff portal" goes to `/members`, "Member portal" goes to `/portal` (see [member-portal.md](member-portal.md)).
- Home page with a link into Members.
- On an empty gym, the home page also offers to load demo data (see [demo-data.md](demo-data.md)).
- Main nav (`navigation` named "Main") with Home, Members, Class types, Sessions and Staff links, then "Signed in as <name>" and "Sign out" (form "Staff account").
- Staff sign-in (`/sign-in`, heading "Staff sign in") has no Main nav and links to the member portal.

## How to get to it (user POV)
Open the site root `/`.

## Driving it with Playwright
Journey `home-navigation`: signed out, `/` lands on staff sign-in, whose "member portal" link reaches `/portal`; then signs in as staff (`lib/staff.mjs`), loads `/`, checks the Main nav is exactly Home, Members, Class types, Sessions, Staff, follows both doors (the member portal has no Main nav), then follows the nav link and the in-page link to `/members`, checks the "Members" heading, then follows the nav links to `/class-types` and `/sessions` and checks each heading, then Staff to `/staff`.

## Gotchas
- The nav uses plain `<a>` tags, so following a nav link is a full page load.
- Staff routes live in `src/app/(staff-portal)/(signed-in)/`, whose layout (`StaffShell`) renders the Main nav; the URLs have no group prefix. `sign-in/` and `setup/[token]/` sit outside `(signed-in)/`. The member portal has its own root layout, so it never shows this nav.
