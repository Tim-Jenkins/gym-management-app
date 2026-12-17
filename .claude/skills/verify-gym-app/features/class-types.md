# Class types

The kinds of class the studio runs (Spin, Yoga, ...) on `/class-types`: an "Add class type" form above a list.

## Sub-features
- Empty state ("No class types yet", `data-testid="class-types-empty"`) when there are none.
- Add: name, default duration (minutes) and default capacity. A valid submission shows "Added <name>.", resets the form, adds a row, and stores the class type with the name trimmed and both numbers stored as numbers.
- Validation: an empty name, or a duration or capacity that is not a positive whole number (only digits count: blank, zero, negative, fractional, "abc", "0x10", "1e2", "+30" are all rejected), shows an alert next to each bad field and stores nothing.
- Duplicate name: compared case-insensitively after trimming. Shows `A class type called "<existing name>" already exists.` and stores nothing.
- List: table labelled "Class types" with name, duration ("45 min") and capacity, sorted by name A to Z. Rows are `data-testid="class-type-row"`. Survives a reload because it is stored on disk (`class-types.json`).

## How to get to it (user POV)
Main nav, then Class types.

## Driving it with Playwright
Journey `class-types`: checks the empty state, adds Spin, submits three rounds of invalid input, tries "SPIN" as a duplicate, adds Yoga, reloads and checks the order, checking stored data after each submission.

## Gotchas
- The form has `noValidate` and the number fields are plain text inputs with `inputMode="numeric"`, so the browser doesn't block bad input and server validation is what gets tested.
- Relies on `run` giving each journey an empty gym; with `drive` on an instance that already has class types it fails at the empty-state step.
- Other features read class types through `src/features/class-types/index.ts` (`listClassTypes`, `findClassType`), not the data file.
- Class types added at the same moment must all be stored: `addClassType` runs one change at a time (`createChangeQueue`). `src/features/class-types/server/repository.test.ts` covers concurrent adds in-process.
