# Gym management app

A Next.js (App Router) and TypeScript app for running a gym. This repo is set up as a kitchen: the codebase, checks and hooks are built so that the easy path for an agent is the right one, and nothing counts as done until it has been proven on the running app.

For any non-trivial task, use the `kitchen` skill (`/kitchen <task>`). It picks a playbook and runs the loop below.

This is Next.js 16, which differs from what you may remember. Before using a Next.js API you're unsure of, read the matching guide in `node_modules/next/dist/docs/`. `AGENTS.md` is written by `next dev`; keep it committed.

## The loop

1. State the intent and an observable done predicate.
2. Read the feature, its map file, and its git history. Copy the nearest good example.
3. Make the gap visible first: a failing journey or test.
4. Make the smallest change. When a lint or type error fires, do what its message says.
5. `npm run check` passes.
6. `npm run verify -- run <journeys>` passes for every feature you touched, then `run all`.
7. The `verifier` subagent checks the change independently.
8. Open a PR with the evidence. Never push to main; the operator merges.
9. If you were corrected, run the `correct` skill.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Dev server on :3000 (data in `.data/`) |
| `npm run check` | Typecheck, lint, suppression check, unit tests, lint-rule tests. The gate for every commit. |
| `npm run verify -- run all` | Launch an isolated app, drive every journey with Playwright, keep evidence in `.verify/evidence/` |
| `npm run verify -- list` | Journeys available |

## Architecture

- `src/app/`: routes only. A page imports a feature's public API and renders it.
- `src/features/<feature>/`: everything for one feature.
  - `index.ts`: the only thing other code may import.
  - `model.ts`: zod schemas, types, pure logic, with `model.test.ts` next to it.
  - `server/`: data access (`repository.ts`) and server actions (`actions.ts`). Starts with `import "server-only"` or `"use server"`.
  - `ui/`: components. Client components get data as props or call server actions.
- `src/lib/server/`: shared server code (env, storage). Storage is a JSON file per collection in `DATA_DIR`, behind each feature's repository.
- New feature: copy the shape of `src/features/members/`, then add its map file and journey in `.claude/skills/verify-gym-app/`.

## Rules and what enforces them

Each rule is enforced by a check, not by this file. If a rule here has no enforcer, the `correct` skill should give it one.

| Rule | Enforced by |
|---|---|
| Features import each other only through `index.ts`; features never import `src/app` | `kitchen/feature-boundaries` |
| Client components never import server code (except `server/actions`) | `kitchen/client-server-boundary` |
| Files in `server/` folders are marked server-only | `kitchen/server-files-marked` |
| Filesystem and Node built-ins only in `server/` folders | `kitchen/data-access-in-server` |
| No `useEffect`/`useLayoutEffect` in product code | `kitchen/no-use-effect` |
| No timers (`setTimeout`, `requestAnimationFrame`, …) in UI code | `kitchen/no-imperative-timers` |
| No comments in `src/`: say it in names, types or tests | `kitchen/no-comments` |
| No `as`, `any` or `!`; parse unknown data with zod | `typescript-eslint` strict, `consistent-type-assertions: never`, strict `tsconfig.json` |
| No `@ts-ignore`/`@ts-expect-error`; lint suppressions need a reason; `kitchen/*` can't be suppressed | `scripts/check-suppressions.mjs` |
| A lint error is fixed as soon as it's written | `.claude/hooks/lint-file.mjs` (after every edit) |
| Don't finish (or let a worktree subagent finish) with failing checks, or with `src/` changes on the branch whose covering journeys haven't passed since | `.claude/hooks/stop-gate.mjs` on `Stop` and `SubagentStop`, journey `covers` |
| Gates (lint rules, configs, hooks, agents, the verify harness, CI) change only with the operator's approval, in worktrees too | `.claude/hooks/protect-gates.mjs` |
| Shell commands don't change gates without approval: a command that clearly writes a gate (`sed -i`, redirects, `cp`/`mv`/`rm`, inline scripts naming a gate, dependency changes) asks first; any other gate change a command makes is put back afterwards | `.claude/hooks/gate-shell.mjs` (before and after every Bash command) |
| Journeys aren't weakened: removed or changed assertions are listed for the verifier | `npm run verify -- audit <base>` |
| No `--no-verify`, no pushing to main, no plain force-push | `.claude/hooks/guard-bash.mjs`, `.githooks/` |
| Every commit passes `npm run check`; every push passes `verify run all` | `.githooks/pre-commit`, `.githooks/pre-push`, CI |

## Judgment calls (no check can enforce these)

- Fix the root cause. A guard or retry around a symptom is not a fix.
- Tests check behaviour users can observe, not internals. Delete a test that can't fail.
- Don't block on the operator for reversible decisions: decide and note it in the PR. Ask only for one-way doors.
