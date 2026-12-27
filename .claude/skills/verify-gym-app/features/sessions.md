# Sessions

One scheduled occurrence of a class type, on `/sessions` (schedule form above the schedule list) and `/sessions/<id>` (edit one session).

## Sub-features
- No class types yet: `/sessions` shows `data-testid="sessions-need-class-type"` with a link to Class types, and no form.
- Empty schedule: "No sessions scheduled yet." (`data-testid="sessions-empty"`).
- Schedule (form "Schedule session"): Class type (select, placeholder "Choose a class type"), Starts at (`datetime-local`), Coach, Capacity. Picking a class type pre-fills Capacity with its default capacity; staff can overwrite it. A valid submission shows "Scheduled <class type> on <start>." and stores the session with the coach trimmed, `startsAt` as an ISO instant and the class type's duration copied into `durationMinutes`.
- Validation: a missing class type, start, coach or capacity, a start that is not in the future ("Choose a start time in the future"), or a capacity that is not a positive whole number shows an alert next to each bad field and stores nothing.
- Schedule list: table "Schedule", rows `data-testid="session-row"` with class type, start ("Tue, 15 Dec 2026, 18:00"), end (start + duration; time only when it ends the same day), coach, capacity, status (`data-testid="session-status"`: "Scheduled" or "Cancelled") and an "Edit" link. Ordered by start, earliest first.
- Edit (form "Edit session" on `/sessions/<id>`): before the session starts, coach, start and capacity can change, with the same rules as scheduling (start in the future, capacity at least 1). From the start time on (including after it ends) the page shows `data-testid="session-started"` and only the Coach field; the server refuses start or capacity changes from a form loaded earlier ("The session has started, so its capacity can't change" / "... start time can't change"). Once the session has any booking (even a cancelled one) its start time can't change ("This session has bookings, so its start time can't change"), and capacity can't go below the number Booked ("N members are booked, so the capacity can't go below N"). "Saved." on success. "Back to schedule" returns to `/sessions`.
- Cancelled: a cancelled session shows `data-testid="session-cancelled"` ("This session is cancelled.") on its page and "Cancelled" in the schedule. Cancelling is done from the Bookings section (see [bookings.md](bookings.md)); sessions owns the `cancelledAt` field and refuses to cancel twice or once started.
- The Bookings section below the edit form belongs to the bookings feature, composed in `src/app/(staff-portal)/sessions/[id]/page.tsx`.

## How to get to it (user POV)
Main nav, then Sessions. Edit from the "Edit" link on a row.

## Driving it with Playwright
Journey `sessions`: checks the no-class-types state, adds Spin and Yoga through the Class types form, checks capacity pre-fill, submits blank and past/zero-capacity forms, schedules Yoga and Spin and checks order and end times, edits the Yoga session (refused then saved), then schedules a Spin session starting at the next whole minute at least 25 seconds away, opens its edit page, waits for it to start, and proves a capacity change is refused and a coach change is saved.

## Gotchas
- The journey waits up to ~85 seconds in real time for the "soon" session to start: the verify harness has no clock control or data seeding, and journeys must use the real user path, so a session that has really started is the only honest way to prove the after-start rule. The boundary itself is pinned in `model.test.ts` with an injected "now".
- Start times are wall-clock times in the studio's time zone (`STUDIO_TIME_ZONE`), whatever the server's `TZ`, and shown formatted on the server in that zone. The journey builds them with `journeys/lib/studio-clock.mjs` in the same zone.
- The duration is copied from the class type when the session is scheduled, so a session's end never depends on later class-type changes.
- Editing rules live in `editRules` in `src/features/sessions/model.ts`. `EditContext` carries plain facts: `now`, `bookedCount` and `hasAnyBooking`, so sessions never imports bookings. The edit form's server action is passed in as `saveChanges`: the route passes bookings' `submitSessionChanges`, which counts bookings and calls `saveSessionChanges` inside the bookings change queue, so a booking can't slip in between the count and the save. Waitlist promotion on a capacity rise arrives with #12.
- Sessions stored before cancelling existed have no `cancelledAt`; the schema reads them as not cancelled. Editing a cancelled session is still allowed (coach, start, capacity) under the same rules.
- Other features read sessions through `src/features/sessions/index.ts` (`findSession`, `listSessions`, `sessionStartsAt`, `sessionEndsAt`, `hasStarted`, `isCancelled`, `cancelSession`, `saveSessionChanges`).
- Scheduling, saving an edit and cancelling run one at a time through a promise queue in `src/features/sessions/server/repository.ts`, so concurrent writes to `sessions.json` can't overwrite each other (a cancel lost to a concurrent schedule would leave a session open whose bookings were already cancelled). `server/repository.test.ts` proves it. One server process only.
