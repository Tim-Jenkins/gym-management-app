# Sign-in limits (password guessing)

Member sign-in at `/portal` and staff sign-in at `/sign-in` limit how many wrong passwords anyone can try (issue #79). Better Auth's own rate limiter covers only its HTTP route, and the app has no `/api/auth` route, so the limit lives in the app: `signInWithinLimits` in `src/lib/server/sign-in-limit.ts`, called by both sign-in server actions instead of `signInToAccount`. The rules are pure functions in `src/lib/sign-in-limit.ts`.

## Sub-features
- **Failures are stored in Postgres** (table `sign_in_failures`: email, client, failed at), because production runs on many serverless instances. Only failed password checks are stored; the password never is.
- **Limits, over a sliding 15-minute window:** 5 failures for one email from one client; 20 failures from one client for any emails; 50 failures for one email from any clients. Reaching any of them refuses the next sign-in without checking the password.
- **Refused message:** "Too many failed sign-ins. Wait 15 minutes, then try again." It is the same for an email with an account and one without, and for members and staff, so it doesn't say whether an email exists. The form keeps the email, as for a wrong password.
- **Refused attempts aren't stored**, so the limit lifts 15 minutes after the last real failure however often someone keeps trying.
- **The right password clears** that client's failures for that email. Every sign-in drops failures older than the window, so the table stays small.
- **The client** is the first address in `x-forwarded-for` (Vercel sets it to the caller's address; `next dev` sets it from the socket when it's missing). With no address, every such sign-in shares one client, `unknown`.
- **One change at a time:** a sign-in runs inside a `change()` that locks `sign_in_failures`, so parallel wrong guesses can't slip past the count. Sign-ins therefore run one after another.

## How to get to it (user POV)
Sign in at `/portal` or `/sign-in` with a wrong password five times; the sixth attempt, even with the right password, shows the message.

## Driving it with Playwright
Journey `sign-in-limits`: Ada signs up. From a guessing client (`x-forwarded-for` set with `page.setExtraHTTPHeaders`), 5 wrong passwords at `/portal` each say "That email and password don't match an account." and store one failure (email and client, no password); the right password then shows the limit message, starts no session and stores nothing. The same for `nobody@example.com`, which has no account. From another client Ada signs in meanwhile. The first staff account gets its password through the setup link, and 5 wrong staff passwords from a third client limit staff sign-in the same way. Then every stored failure is moved 15 minutes into the past, and the right passwords work from the guessing clients; the failures are gone.

## Gotchas
- The journey can't wait 15 minutes, so it moves the stored failures' `failed_at` back in the run's database to stand for time passing. That is the only direct write; the app has no way to reset limits, and nothing in production does either. Unit tests (`src/lib/sign-in-limit.test.ts`, `src/lib/server/sign-in-limit.test.ts`) pass the clock in.
- `x-forwarded-for` can be set by anyone where no proxy overwrites it (`next dev`, a self-hosted server without one). There the per-client limits can be dodged, and the 50-per-email limit is what holds.
- Fill the sign-in form only after the previous submission settles: React resets the form when the action returns.
