# Sign up

`/portal/sign-up`: the only way a member comes to exist (CONTEXT.md "Signing up"). It creates an account and its member together. Staff no longer have an "Add member" form; `/members` says "New members join by signing up in the member portal."

## Sub-features
- Form "Sign up": Name, Email, Password, "Sign up". Success signs the new member in and lands on `/portal/home` ("Signed in as <name>"). The member starts with no membership and no credits; they buy a class pack or start a membership in the portal, or staff give them one.
- Stored: one `accounts` row (email lowercased, name trimmed), one `account_credentials` row with the password hashed, one `account_sessions` row, and one `members` row with the same name and email, `membership: null` and `accountId` naming the account.
- Both rows are written in one transaction: `signUpMember` (members repository) runs a change of the members store, checks no member has the email, calls Better Auth's sign-up inside that change and then writes the member. Better Auth's Drizzle adapter is given `databaseJoiningChanges()` (`src/lib/server/store.ts`), whose `transaction()` joins the running change, so if the member can't be stored the account is rolled back too (`src/features/members/server/repository.test.ts`).
- Validation (`parseSignUp` in `src/features/member-portal/model.ts`): "Enter your name", "Keep the name to 120 characters or fewer", "Remove the hidden character from the name", "Enter a valid email address", "Use at least 8 characters for your password", "Keep the password to 128 characters or fewer". Nothing is stored; the name and email stay filled in, the password doesn't.
- Duplicate email (any case), whether an account or a member (such as a demo member) already has it: "<email> already has an account. Sign in instead." Nothing is stored.
- Emails never change after sign-up: neither the portal nor the staff portal can edit them, so a member's email always matches their account's.

## How to get to it (user POV)
`/portal`, then "Sign up".

## Driving it with Playwright
Journey `sign-up`: staff schedule a Spin session and `/members` has no Add member form; at phone size from `/portal` follows "Sign up", submits an empty form and then a 121-character name, bad email and short password (alerts, nothing stored, name and email kept); signs up "  Ada Lovelace " / "ADA@Example.com" and lands on home; checks the stored account, member link, hashed password and session cookie; buys 5 credits, books the session; signs out (cookie and session row gone, schedule redirects); a wrong password and an unknown email are refused with the email kept; signs back in with different case and sees the booking; a signed-in visit to sign-up goes home; a duplicate email in other case is refused with nothing stored; Grace signs up and staff see both members.

Other journeys create members through `scripts/journeys/lib/members.mjs`: `signUp`, `signIn`, `signInAs` (by stored name), and `addMember` (sign up, then staff start a membership and sell a pack).

## Gotchas
- Two people signing up with the same email at once can't both succeed: the change locks the `members` table and the email is unique on both tables.
- No email verification: anyone can sign up with any email (ADR 0003 accepts this until email is in scope).
