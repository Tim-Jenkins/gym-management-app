# Home and navigation

The landing page and the main navigation bar on every page.

## Sub-features
- Home page with a link into Members.
- Main nav (`navigation` named "Main") with Home, Members and Class types links.

## How to get to it (user POV)
Open the site root `/`.

## Driving it with Playwright
Journey `home-navigation`: loads `/`, follows the nav link and the in-page link to `/members`, checks the "Members" heading, then follows the nav link to `/class-types` and checks the "Class types" heading.

## Gotchas
- The nav uses plain `<a>` tags, so following a nav link is a full page load.
