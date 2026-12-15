---
name: kitchen
description: "Run work through this repo's inner loop: state the intent, make the smallest change inside the guardrails, pass npm run check, prove it on the running app, have an independent verifier try to break it, then open a PR with evidence. Use for /kitchen <task>, and for any non-trivial bug fix, feature, refactor, investigation, overnight run or batch of parallel tasks in this repo."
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
8. **Ship:** small commits, each passing `npm run check`, on a branch, then `gh pr create` with the body below. A PR is ready only when `gh pr checks --watch` is green on its latest commit: a local pass is not enough, and every new commit needs its own green CI. Never push to main. The operator merges.
9. **Learn:** if the operator corrected you during this task, or the verifier found a mistake you could repeat, run the `correct` skill before finishing.

## Principles

- **Smallest change.** Less code, fewer layers, no speculative options.
- **Root causes.** Find the first place it went wrong and fix it there.
- **Parse at the boundary, trust inside.** zod at inputs (forms, env, files, network), plain types everywhere else. No `as`, no `any`, no `!`.
- **Features own their code.** Other features use only a feature's `index.ts`. Server code lives in `server/`.
- **Build the lever.** For repetitive edits or checks, write the script or codemod and run it; don't hand-edit twenty files.
- **Don't block on the operator for reversible choices.** Decide, note it in the PR, keep going. Ask only for one-way doors: data loss, deleting others' work, changing a gate, anything outside this repo.

## Gates

Gates are the files that decide what counts as green: lint rules and configs, `tsconfig.json`, hooks, agents, the verify harness, `scripts/`, CI and dependencies (the list is in `scripts/gates.mjs`). These rules are adapted from pstack's `autopilot-full` playbook:

- Anything that loosens a gate needs a verifier's proof that it is right, then the operator's countersign, because you are the one who wants green. Propose it in the PR and say why; CI holds the PR until the operator adds the `gate-change` label. Never add that label yourself.
- A disabled or soft-failed check always comes out, because it stops guarding every case.
- Never bypass an approval GitHub enforces (branch protection, required checks, required reviews).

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

Lead with the outcome and the done predicate's status. Then the evidence (journey results, verifier verdict, PR link), decisions you made, and anything waiting on them. No step-by-step narration.
