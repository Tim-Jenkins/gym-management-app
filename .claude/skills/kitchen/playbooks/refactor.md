### Refactor

1. State the invariant: what users can observe must not change. Run `npm run verify -- run all` first and keep the evidence as the "before".
2. If more than a handful of call sites change, write a codemod or script and commit it with the change, so the verifier can rerun it.
3. Migrate every caller and delete the old way in the same change. No compatibility layers.
4. `npm run check` and `npm run verify -- run all` pass with the same journeys, unchanged. A journey edited to make a refactor pass is a behaviour change: stop and say so.
5. Verifier, then PR.
