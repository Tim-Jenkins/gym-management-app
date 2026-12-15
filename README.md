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
