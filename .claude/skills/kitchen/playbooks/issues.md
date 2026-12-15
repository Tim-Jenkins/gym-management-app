### Issues

Build a set of GitHub issues end to end: plan the order, build, verify, merge, and start what was waiting. The operator isn't reviewing; don't stop to ask. Decide, record it in the run report, and keep going.

1. **Read.** `gh issue view <n>` for each issue. Each one gives an intent, a done predicate, a scope and "Depends on". Read every file it names (such as `CONTEXT.md` or an ADR) before planning. If a named file is missing from `main`, park the issue with that reason.
2. **Plan.** Order the issues by "Depends on". An issue is ready when everything it depends on is merged to `main`. Issues that are ready together, and don't touch the same files, form a wave. Write the plan as the first comment on the run report (see the kitchen skill).
3. **Build a wave.** One `builder` subagent per ready issue, each in its own worktree branched from the latest `main` (`git fetch origin` first). Each brief: the issue number and its full text, the done predicate as the issue states it, the features it may touch, "run `npm ci` in your worktree first", and "open a PR whose body includes `Closes #<n>`, then report; don't merge".
4. **Check each builder's claims** against its branch: the evidence folders exist and passed, and the PR exists with `Closes #<n>`. Don't trust a summary.
5. **Merge** each PR by the merge rules in the kitchen skill. Merge PRs in the same wave one at a time, updating the next branch after each merge.
6. **Repeat.** After each merge, re-check which issues are now ready and start them. Don't wait for the whole wave.
7. **When something fails:**
   - Verifier ISSUES or red CI: send it back to that PR's builder, with the findings, to fix. After three failed rounds on one PR, park the issue with a summary of what failed and stop starting anything that depends on it.
   - A PR that changes a gate waits for the operator's label. Its dependents wait too; independent issues carry on.
   - A one-way door (data loss, anything outside this repo): park it and carry on with the rest.
8. **Finish** when every issue is merged or parked. Close the run report with a summary and comment on each parked issue with why it stopped. Then reply to the operator per the kitchen skill.
