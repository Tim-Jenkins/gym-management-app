# Gym management app

Next.js + TypeScript, set up for agent-driven development with Claude Code. See `CLAUDE.md` for how work flows through the repo.

## Setup

```sh
npm install                      # also points git at .githooks/
npx playwright install chromium  # browser for verification
npm run check                    # typecheck, lint, tests
npm run verify -- run all        # drive the real app, evidence in .verify/evidence/
npm run dev                      # http://localhost:3000
```

## Working with Claude Code

- `/kitchen <task>`: run a task through the inner loop (bug fix, feature, refactor, investigation, overnight, parallel). Agents merge their own PRs once the verifier and CI agree.
- `/kitchen issues 7-12`: build GitHub issues end to end in dependency order. Read the `kitchen-report` issue it opens to see what landed.
- `/correct`: turn repeated corrections into lint rules, types or tests.
- `/maintain-verification`: keep the feature map and journeys in step with the app.
- `/verify-gym-app`: how verification works and how to add a journey.

Hooks in `.claude/settings.json` give fast feedback: they lint every edit, stop Claude finishing with failing or unverified changes, and ask before it edits a gate. Enforcement lives on GitHub: branch protection on `main` requires the `check`, `verify` and `gates` CI jobs, and `gates` fails any PR that changes a gate file until the operator adds the `gate-change` label.

## Error reporting (Sentry)

Server and browser errors go to Sentry only from Vercel preview and production deployments, and only once `NEXT_PUBLIC_SENTRY_DSN` is set in Vercel. Everywhere else (`npm run dev`, `verify`, CI, local builds) Sentry isn't started and nothing is sent, DSN or not. Each event carries the deployment: release = `VERCEL_GIT_COMMIT_SHA`, environment = `VERCEL_ENV`, tag `deployment` = `VERCEL_URL`. Only errors are sent: no tracing, logs or session replay, to stay within Sentry's free plan.

| Setting | Where | Needed for |
|---|---|---|
| `NEXT_PUBLIC_SENTRY_DSN` | Vercel (preview and production) | Sending errors. It's built into the browser bundle, so redeploy after setting it. |
| `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` | Vercel (build), GitHub Actions | Source-map upload during `next build` (skipped without a token), and `scripts/sentry-new-errors.mjs` |

- `GET /api/deliberate-error` on a preview throws an error naming the deployment, to check reporting end to end. It is a 404 everywhere else.
- `node scripts/sentry-new-errors.mjs <release> <since> [environment]` lists error issues first seen in that release since that time (default environment `production`). It exits 1 if there are any (a failed deploy), 2 if it couldn't ask Sentry, and 0 when the deploy is clean. The production deploy flow (#64) runs it after a deploy.
