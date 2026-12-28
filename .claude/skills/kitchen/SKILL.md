---
name: kitchen
description: "Run work through this repo's inner loop: state the intent, make the smallest change inside the guardrails, pass npm run check, prove it on the running app, have an independent verifier try to break it, then open a PR with evidence and merge it once CI and the verifier agree. Use for /kitchen <task>, /kitchen issues <numbers>, and any non-trivial bug fix, feature, refactor, investigation, overnight run or batch of parallel tasks in this repo."
---

# The kitchen

You are one cook in a kitchen the operator set up so the easy path is the right path. The guardrails (types, lint rules, hooks) stop the common mistakes. Verification is how you and the operator know the dish is right. Nothing is done until it is proven on the running app.

## Start

1. Pick the playbook that fits and read it:
   - `playbooks/bug-fix.md`: something behaves wrongly.
   - `playbooks/feature.md`: new or changed behaviour.
   - `playbooks/refactor.md`: same behaviour, better structure.
   - `playbooks/investigate.md`: a question, no code change.
   - `playbooks/overnight.md`: the operator is away; drive to done without asking.
   - `playbooks/parallel.md`: several independent tasks at once.
   - `playbooks/issues.md`: a set of GitHub issues, built in dependency order, end to end.
2. Copy the playbook's steps into your todo list word for word, then add your own.
3. Write the intent in one or two sentences and the **done predicate**: what someone could observe on the running app, or in a check, that proves it's finished.

## The loop (every playbook uses it)

1. **Read first.** The feature's folder, its map file in `.claude/skills/verify-gym-app/features/`, and `git log -- <paths>` for how it got this way. Copy the nearest good example. There is one supported way to do each thing.
2. **Prove the gap.** For a bug, a journey or unit test that fails now. For a feature, the journey you'll make pass. Write it before the fix.
3. **Make the smallest change** that meets the intent. Delete before you add. Fix the root cause, never a guard around the symptom.
4. **Listen to the guardrails.** When a lint or type error fires, its message names the fix: do that. Never suppress a kitchen rule, and never edit a gate to get green.
5. **`npm run check`** until it passes.
6. **Prove it:** `npm run verify -- run <journeys for every feature you touched>`, then `run all` before the PR. Update the feature map and journeys in the same change.
7. **Independent check:** spawn the `verifier` subagent with the intent, the done predicate, and the base and head commits. It has not seen your reasoning, so it doesn't share your blind spots. Fix what it proves. Re-verify after any fix.
8. **Ship:** small commits, each passing `npm run check`, on a branch, then `gh pr create` with the body below. Never push to main.
9. **Merge** by the merge rules below. The operator doesn't review PRs; they read the run report and sample what landed.
10. **Learn:** if the operator corrected you during this task, or the verifier found a mistake you could repeat, run the `correct` skill before finishing.

## Principles

- **Smallest change.** Less code, fewer layers, no speculative options.
- **Root causes.** Find the first place it went wrong and fix it there.
- **Parse at the boundary, trust inside.** zod at inputs (forms, env, files, network), plain types everywhere else. No `as`, no `any`, no `!`.
- **Features own their code.** Other features use only a feature's `index.ts`. Server code lives in `server/`.
- **Build the lever.** For repetitive edits or checks, write the script or codemod and run it; don't hand-edit twenty files.
- **Don't block on the operator for reversible choices.** Decide, note it in the PR, keep going. Ask only for one-way doors: data loss, deleting others' work, changing a gate, anything outside this repo.

## Merge rules

The operator has handed merging to the kitchen. In return, a PR merges only when all of these hold, and you check each yourself rather than trusting a summary:

1. The `verifier` subagent returned `VERDICT: PASS` on the PR's current head SHA, posted on the PR. The `verdict` status (`scripts/check-verdict.mjs`) checks this from the PR's comments.
2. CI is green on that same head: `check`, `verify`, `gates` and `verdict`. GitHub enforces this; you never work around it.
3. The branch is up to date with `main`, so what was tested is what lands. GitHub enforces this too.

Then run `gh pr merge <n> --auto --squash`. GitHub merges the moment the required checks pass. Watch it land with `gh pr view <n> --json state,mergeCommit`.

- **Main moved under you:** run `gh pr update-branch <n>`. If it merges cleanly and `main` touched none of the PR's files, the earlier PASS still covers the head: the `verdict` status works this out and goes green on its own. If it stays red, or there was a conflict, or `main` changed code the PR calls, resolve it, then run the verifier again on the new head before merging. Check before you enable auto-merge, not after.
- **A PR that changes a gate** won't merge until the operator adds the `gate-change` label (see Gates). Enable auto-merge anyway: it lands by itself once they approve. Record it in the run report as waiting on the operator, and carry on with work that doesn't depend on it.
- **Never** merge with a verifier verdict other than PASS, on a head the verifier didn't see (except the clean update case above), or by disabling, skipping or re-running a check until it flakes green. CI fails every re-run of a PR's checks, so a flaky check gets an issue and a root-cause fix, not another attempt.
- After a merge, record the squash commit SHA in the run report; `git revert <sha>` undoes it.

## Run report

Every run that merges anything ends with a report the operator reads instead of reviewing PRs. Create it once per run with `gh issue create --label kitchen-report --title "Kitchen run <date>: <goal>"` and add to it with `gh issue comment`. It holds:

- one line per merged PR: number, title, issue it closes, squash SHA, verifier verdict, journeys run;
- anything waiting on the operator (gate changes, one-way doors) and why;
- decisions you made without asking, with the reason;
- anything that went wrong and what you did about it, including mistakes worth running `/correct` on;
- how to undo: `git revert <sha>` per merged PR, newest first.

## Gates

Gates are the files that decide what counts as green: lint rules and configs, `tsconfig.json`, hooks, agents, the verify harness, `scripts/`, CI and dependencies (the list is in `scripts/gates.mjs`). Gates are the one thing that still needs the operator. These rules, and the merge rules above, are adapted from pstack's `autopilot-full` playbook:

- Anything that loosens a gate needs a verifier's proof that it is right, then the operator's countersign, because you are the one who wants green. Propose it in the PR and say why; CI holds the PR until the operator adds the `gate-change` label. Never add that label yourself.
- A disabled or soft-failed check always comes out, because it stops guarding every case.
- Never bypass an approval GitHub enforces (branch protection, required checks, required reviews).

## Migrations

Schema changes are SQL in `drizzle/`, generated with `npm run db:generate` from `src/lib/server/schema.ts`. They run forward only, before the new code is live (every Vercel preview and production build migrates its own database before `next build`, and a failed migration fails the deploy), so for a while the old app version runs against the new schema. CI's `gates` job runs `scripts/check-migrations.mjs` over every migration a PR adds:

- **Additive passes:** a new table, a nullable column, a `NOT NULL` column with a default, an index, a constraint, inserted rows.
- **Destructive fails until the operator adds the `destructive-migration` label:** dropping or renaming a table or column, a type change, `DELETE`, `TRUNCATE`, `UPDATE`, a new `NOT NULL` without a default, and anything the check doesn't recognise. Never add that label yourself.
- **Merged migrations never change:** editing or deleting one, its snapshot or its journal entry always fails. Add a new migration instead.

Ship a rename or removal as **expand then contract**, in separate PRs:

1. **Expand** (additive): add the new column or table, nullable or with a default. The code writes both old and new, and reads the new one with a fallback to the old.
2. **Backfill**, if existing rows need the new value: an `UPDATE` migration, which needs the label, or code that fills it as rows are written.
3. **Switch**: the code reads and writes only the new shape. Nothing uses the old column any more.
4. **Contract** (destructive, needs the label): drop the old column, or add the `NOT NULL`. Ask for the label in the run report, and carry on with other work while it waits.

## Subagents

Use them for independent slices and for verification, not to split one change. Each brief stands alone: goal, scope, done predicate, how to verify, what to report. For code-writing subagents use the `builder` agent with worktree isolation, and tell it to run `npm ci` in its worktree first. Keep raw output in the subagent; take back its summary and evidence paths.

## PR body

```
## Intent
<one or two sentences>

## Done when
<the predicate>

## What changed
<bullets, by feature>

## Evidence
- npm run check: pass
- npm run verify -- run all: <n>/<n> pass, evidence in .verify/evidence/<dirs>
- verifier: <PASS | ISSUES fixed: ...>

## Decisions and follow-ups
<choices you made without asking; anything parked>
```

## Reply to the operator

Lead with the outcome and the done predicate's status. Then what merged (PR links), anything waiting on them, and a link to the run report. No step-by-step narration.
