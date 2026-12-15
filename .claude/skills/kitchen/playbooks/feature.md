### Feature

1. Name the data shape first: the zod schema and types in the feature's `model.ts`. Everything else follows from it.
2. Add the feature's map file and journey (or extend existing ones) describing the user path and the observable end state. Run it; it should fail.
3. Build in the feature folder: `model.ts`, then `server/` (repository, actions), then `ui/`, then export from `index.ts`, then the route in `src/app/`.
4. Unit-test the logic in `model.ts` by behaviour, not implementation.
5. `npm run check`, then the journey passes, then `npm run verify -- run all`.
6. Verifier, then PR.
