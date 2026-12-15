### Parallel tasks

1. Split the work into tasks that don't touch the same files. If two do, do them in sequence.
2. Spawn one `builder` subagent per task with worktree isolation. Each brief: the task, its done predicate, the features it may touch, "run `npm ci` in your worktree first", and "open a PR, then report; don't merge".
3. Each builder runs the kitchen loop on its own task, including its own verifier.
4. When they report, check each claim against its evidence folder and branch. Don't trust a summary.
5. Merge each PR by the kitchen skill's merge rules, one at a time, updating the next branch after each merge.
6. Report to the operator one line per task: PR, merged or why not, follow-ups, plus the run report link.
