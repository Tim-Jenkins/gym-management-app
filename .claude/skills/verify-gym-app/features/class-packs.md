# Class packs

A "Class packs" section on each member's page (`/members/<id>`): the member's credit balance, a "Sell class pack" form, and a table of their packs. No payment is taken.

## Sub-features
- Credit balance (`data-testid="credit-balance"`): total credits left across all the member's packs, e.g. "0 credits", "1 credit", "61 credits".
- Sell: "Credits" field, any whole number 1-50 (digits only after trimming). A sale shows "Sold a pack of N credits.", resets the form, raises the balance by N and stores the pack in `class-packs.json` with `credits: N` and `creditsUsed: 0`.
- Validation: 0, 51, "2.5", "1e2", blank (anything not digits-only in range) shows "Enter the number of credits as a whole number from 1 to 50" and stores nothing.
- Pack list: table labelled "Class packs", oldest first, rows `data-testid="class-pack-row"` with the sale date (e.g. "1 Jan 2027", the day it was sold in the studio's time zone, `STUDIO_TIME_ZONE`) and "<left> of <size>" (`data-testid="class-pack-remaining"`). Empty state `data-testid="class-packs-empty"`.
- For booking (used by the bookings feature, see [bookings.md](bookings.md)): `index.ts` exports `creditBalance(memberId)`, `spendCredit(memberId)` (takes one credit from the oldest pack with credits left and returns its `packId`, or `{ ok: false, reason: "no-credits" }`) and `refundCredit(packId)`. Covered by `model.test.ts`; the `bookings` journey checks the balance after each spend and refund.

## How to get to it (user POV)
Main nav, then Members, then click the member's name. The section is below the member details.

## Driving it with Playwright
Journey `class-packs`: adds a member with no membership, opens their page, checks 0 credits and the empty state, submits 0, 51, 2.5, 1e2 and blank (each refused, nothing stored), sells 10, 1 and 50 credits checking the balance after each, reloads and checks 61 credits, three rows "10 of 10", "1 of 1", "50 of 50", each sold today (local date), and the stored packs.

## Gotchas
- The section is composed in the route (`src/app/(staff-portal)/members/[id]/page.tsx`), not inside `MemberPage`, so `members` doesn't depend on `class-packs`. It renders after `<main>`.
- Packs never expire yet.
- Spending and refunding are store changes: each is a transaction that locks `class_packs`, so they run one at a time across servers. Spending a credit for a booking joins the booking's transaction, so a failed booking never keeps the spent credit.
