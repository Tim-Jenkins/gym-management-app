# Home and navigation

The landing page and the main navigation bar on every page.

## Sub-features
- Home page with a link into Members.
- On an empty gym, the home page also offers to load demo data (see [demo-data.md](demo-data.md)).
- On an empty gym, the home page offers to load demo data (see [demo-data.md](demo-data.md)).
- Main nav (`navigation` named "Main") with Home, Members, Class types and Sessions links.

## How to get to it (user POV)
Open the site root `/`.

## Driving it with Playwright
Journey `home-navigation`: loads `/`, follows the nav link and the in-page link to `/members`, checks the "Members" heading, then follows the nav links to `/class-types` and `/sessions` and checks each heading.

## Gotchas
- The nav uses plain `<a>` tags, so following a nav link is a full page load.
