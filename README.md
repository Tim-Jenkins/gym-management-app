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

- `/kitchen <task>`: run a task through the inner loop (bug fix, feature, refactor, investigation, overnight, parallel).
- `/correct`: turn repeated corrections into lint rules, types or tests.
- `/maintain-verification`: keep the feature map and journeys in step with the app.
- `/verify-gym-app`: how verification works and how to add a journey.

Hooks in `.claude/settings.json` lint every edit, block finishing with failing or unverified changes, ask before anyone changes a gate (by editing it or through a shell command, which puts back unapproved gate changes), and refuse `--no-verify` and pushes to main.
