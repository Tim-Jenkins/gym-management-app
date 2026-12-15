# Add a member

The "Add member" form at the top of `/members`.

## Sub-features
- Valid submission: shows "Added <name>.", resets the form, adds a row, stores the member with the email lowercased.
- Validation: an empty name or invalid email shows an alert next to each field, and nothing is stored. A name over 120 characters shows "Keep the name to 120 characters or fewer".
- Duplicate email: shows "<email> is already a member." and nothing is stored.

## How to get to it (user POV)
Main nav, then Members. The form is above the list.

## Driving it with Playwright
Journey `add-member`: covers all three sub-features, including the over-long name, and checks the stored data after each submission.

## Gotchas
- The form has `noValidate`, so the browser doesn't block bad input and server validation is what gets tested.
