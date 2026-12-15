### Overnight run

The operator is away. Don't ask; decide, log, and keep going. Stop only at a one-way door, and then park that item and continue with the rest.

1. Write the contract at the top of `.verify/decisions.tsv` (create it): goal, done predicate, branch, and what you may not do.
2. Work on a fresh branch (or a worktree per task, see `parallel.md`).
3. Loop until the done predicate holds: smallest justified change, `npm run check`, verify the touched features, then keep it with a commit, or discard it with `git restore`. Append one row per decision to `decisions.tsv`: time, step, decision, reason, evidence path, result.
4. Never relax the done predicate to declare victory, and never weaken a journey or a gate. A plateau means try a different approach. A real dead end gets written up in `decisions.tsv` with what you tried.
5. Before stopping: `npm run verify -- run all`, verifier on the final head, PR opened (not merged), and `gh pr checks --watch` green on that head.
6. Morning report: what's done, the PR and its CI status, the verifier's verdict, items parked at one-way doors (including any gate change waiting for the `gate-change` label), and the path to `decisions.tsv`.
