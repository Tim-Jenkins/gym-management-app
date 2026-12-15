---
name: maintain-verification
description: "Keep the verify-gym-app skill honest as the app changes: check every feature in the map against the source, drive every journey live, find user-facing features with no map entry, and fix the map and journeys in one PR. Use for /maintain-verification, after a batch of feature work, or when a journey fails for a reason that isn't a product bug."
---

# Maintain verification

The feature map and journeys rot the moment the app changes. This is the upkeep pass. Edit only `.claude/skills/verify-gym-app/` here, never product code.

1. **Index.** Every file in `features/` is in `features/README.md`, every journey is named by a feature, every path in a journey's `covers` exists, and nothing points at a missing file.
2. **Source pass.** For each feature file, read the routes, components and actions it describes (one subagent per feature when there are many). Flag drift: a sub-feature that no longer exists, a label that changed, a path that moved.
3. **Missing features.** List user-facing routes (`src/app/**/page.tsx`), forms and actions. Anything a user can reach without a map file and journey is a gap.
4. **Live pass.** `npm run verify -- run all`. For each failure, decide:
   - doc or journey drift (the app is right, the map is stale): fix the map or journey;
   - harness gap (it works, the journey can't drive it): fix the journey or CLI;
   - product bug (the app is wrong): don't touch product code; report it to the operator with its evidence folder.
5. **Ship.** If anything changed, one PR with the fixes and a passing `run all`. Otherwise report "clean" with what was covered.

Never weaken a journey to make it pass. A journey that can't reach its precondition fails, with the reason recorded under Gotchas.
