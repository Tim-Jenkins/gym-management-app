### Bug fix

1. Reproduce on the running app with `npm run verify`: extend the feature's journey, or write a scratch journey in `.verify/scratch/`, until it fails for the reported reason. Reproduce twice; a bug you can't reproduce isn't understood yet.
2. Find the root cause: trace the symptom back to the first wrong state. Read `git log -p` for the area; check if a past change introduced it.
3. Add the cheapest lasting test that fails now: a unit test for logic, a journey step for behaviour.
4. Fix at the root, smallest change.
5. The new test passes, and so do `npm run check` and `npm run verify -- run all`.
6. Verifier, then PR. In the PR, say the root cause in one line.
7. Ask: could this class of bug be made impossible? If so, propose it via the `correct` skill.
