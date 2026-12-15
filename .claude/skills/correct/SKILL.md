---
name: correct
description: "Turn the mistakes agents keep making in this repo into things that can't happen: architecture first, then types, then a lint rule whose error names the fix, then a test, and written rules last. Mines git history, PR reviews and past Claude Code sessions. Use for /correct, after the operator corrects you, or when the verifier finds a mistake that could recur."
---

# Correct

Every correction the operator gives is a sign the kitchen let a mistake through. Fix the kitchen, not just this dish.

Assume the next contributor is an agent that only sees the files it opens, copies the nearest example, and takes the shortest path that compiles. Make the right change also the easy one.

## 1. Find the mistake classes

Gather evidence, then group it. A class counts once it has happened twice.
- The correction that triggered this run, if any.
- `git log`: reverts, "fix" commits that follow a feature commit, PR review comments (`gh pr list --state all`, `gh pr view <n> --comments`).
- Past Claude Code sessions for this repo: `~/.claude/projects/<slug>/*.jsonl`, where `<slug>` is this repo's absolute path with every `/` and `.` turned into `-`. Search the operator's messages for corrections ("no", "don't", "instead", "again", "why did you"). For more than a few sessions, give slices to subagents and take back only their findings.
- Workarounds the code admits to: suppressions with reasons, odd helper names, duplicate ways of doing one thing.

## 2. Fix each class at the highest level that works

1. **Architecture.** One owner per piece of state, one supported way per task. Delete the old way and any dead code an agent could copy. Make the wrong import impossible (feature `index.ts`, `server/` folders).
2. **Types.** Make the bad state unrepresentable: branded ids, unions instead of flags, zod at the boundary.
3. **Lint rule.** Add a rule to `eslint-rules/plugin.mjs` whose message names the file, function or pattern to use instead. Add valid and invalid cases to `plugin.test.mjs`, including the real past mistake as an invalid case. If the bad pattern is already common, fix the existing cases in the same change.
4. **Test or journey.** For behaviour, a test that fails when the behaviour breaks and keeps passing when only internals change.
5. **CI check.** For a rule about what may land, as opposed to what the code looks like: a script in `scripts/` run by CI, which checks the diff or the build. Agents can't edit their way past a check that runs from `main`.
6. **Written rule, last.** Only for judgment calls nothing can check. Add it to CLAUDE.md with an example of the mistake.

Enforce rules on the code (lint, types, tests, CI), never on agent actions. Don't add hook logic that parses or polices shell commands: the shell can always find another way round, and that's how this kitchen's hooks once grew to 600 lines with holes. Hooks are for fast feedback only.

Editing a gate (anything in `scripts/gates.mjs`) asks the operator, and CI holds the PR until they add the `gate-change` label. That's expected here: say which class it fixes and show the evidence.

## 3. Prove and record

- Each new check fails on the real past mistake and passes on the fixed code. `npm run check` passes.
- One commit per class.
- Update the rule table in CLAUDE.md: rule, what enforces it. When a rule was already in the table and the mistake happened anyway, nothing really enforced it: fix that at a higher level now. Drop a written rule once a check makes the mistake impossible.

**Reply:** each class with its evidence, the level you chose, why a higher level didn't work, and the proof that the check fires.
