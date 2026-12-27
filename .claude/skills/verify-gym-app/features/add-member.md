# Add a member

The "Add member" form at the top of `/members`.

## Sub-features
- Valid submission with a membership: Membership (Monthly or Annual) and a Start date (defaults to today in the studio's time zone). Shows "Added <name>.", resets the form, adds a row with the plan, start date and status, stores the member with the email lowercased and `membership: { plan, startsOn }`.
- Valid submission with "No membership": the start date is ignored, the row shows "No membership", and the member is stored with `membership: null` (they will book with class-pack credits).
- Validation: an empty name or invalid email shows an alert next to each field, and nothing is stored. A name over 120 characters shows "Keep the name to 120 characters or fewer". A membership with no start date shows "Enter the membership start date".
- Duplicate email: shows "<email> is already a member." and nothing is stored.

## How to get to it (user POV)
Main nav, then Members. The form is above the list.

## Driving it with Playwright
Journey `add-member`: adds a member with an annual membership starting in 30 days (checks "Starts <date>" and the stored start date), adds one with no membership, rejects a membership with an empty start date, then the validation, over-long name and duplicate cases, checking the stored data after each submission.

## Gotchas
- The form has `noValidate`, so the browser doesn't block bad input and server validation is what gets tested.
- The membership select is labelled "Membership" and the date input "Start date"; `getByLabel("Membership")` is a substring match, so don't give the date input a label containing "Membership".
- Two staff adding members at the same moment must both be stored: `addMember` is a change of the members store, a transaction that locks the `members` table, so the duplicate-email check and the insert can't race, across servers too. Two-tab timing is unreliable in a journey, so `src/features/members/server/repository.test.ts` covers concurrent adds in-process.
