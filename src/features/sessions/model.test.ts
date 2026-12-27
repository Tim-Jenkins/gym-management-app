import { describe, expect, it } from "vitest";
import { cancelSessionAt, editSession, formatEnd, hasStarted, isCancelled, parseNewSession, parseWallClock, Session, sessionEndsAt, sortByStart, toWallClock } from "./model";
import { studioInTimeZone } from "@/lib/studio-time-zone-for-tests";

studioInTimeZone("UTC");

const CLASS_TYPE_ID = "6f1c1f2e-8a5b-4c1d-9e2f-0a1b2c3d4e5f";
const CAPACITY_ERROR = "Enter the capacity as a whole number of places above zero";
const START = new Date(Date.UTC(2026, 11, 20, 18, 0));
const BEFORE_START = new Date(Date.UTC(2026, 11, 20, 17, 59, 59, 999));
const NO_BOOKINGS = { bookedCount: 0, hasAnyBooking: false };

function session(overrides: Partial<Record<keyof Session, unknown>> = {}): Session {
  return Session.parse({
    id: "7f1c1f2e-8a5b-4c1d-9e2f-0a1b2c3d4e5f",
    classTypeId: CLASS_TYPE_ID,
    startsAt: START.toISOString(),
    durationMinutes: 45,
    coach: "Ana",
    capacity: 20,
    createdAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  });
}

describe("wall-clock times from the form", () => {
  it("round-trip through the datetime-local format", () => {
    expect(toWallClock(START)).toBe("2026-12-20T18:00");
    expect(parseWallClock("2026-12-20T18:00")?.getTime()).toBe(START.getTime());
  });

  it.each(["", "2026-12-20", "2026-12-20 18:00", "2026-02-30T10:00", "2026-12-20T24:00", "tomorrow"])("rejects %j", (text) => {
    expect(parseWallClock(text)).toBeUndefined();
  });
});

describe("parseNewSession", () => {
  const now = new Date(Date.UTC(2026, 11, 15, 12, 0));

  it("trims the coach and reads the start and capacity from form text", () => {
    expect(parseNewSession({ classTypeId: CLASS_TYPE_ID, startsAt: "2026-12-20T18:00", coach: " Ana ", capacity: "12" }, now)).toEqual({
      ok: true,
      value: { classTypeId: CLASS_TYPE_ID, startsAt: START, coach: "Ana", capacity: 12 },
    });
  });

  it("explains that a coach's name with a NUL character can't be stored, instead of failing", () => {
    const result = parseNewSession({ classTypeId: CLASS_TYPE_ID, startsAt: "2026-12-20T18:00", coach: "A\u0000na", capacity: "12" }, now);
    expect(result).toEqual({ ok: false, fieldErrors: { coach: "Remove the hidden character from the coach's name" } });
  });

  it("reports one message per missing field", () => {
    expect(parseNewSession({ classTypeId: "", startsAt: "", coach: "  ", capacity: "" }, now)).toEqual({
      ok: false,
      fieldErrors: {
        classTypeId: "Choose a class type",
        startsAt: "Enter the start date and time",
        coach: "Enter the coach's name",
        capacity: CAPACITY_ERROR,
      },
    });
  });

  it("refuses a start that is not after now, and a capacity below 1", () => {
    expect(parseNewSession({ classTypeId: CLASS_TYPE_ID, startsAt: toWallClock(now), coach: "Ana", capacity: "0" }, now)).toEqual({
      ok: false,
      fieldErrors: { startsAt: "Choose a start time in the future", capacity: CAPACITY_ERROR },
    });
  });

  it.each(["-1", "1.5", "abc", "1e2"])("refuses %j as a capacity", (capacity) => {
    expect(parseNewSession({ classTypeId: CLASS_TYPE_ID, startsAt: "2026-12-20T18:00", coach: "Ana", capacity }, now)).toEqual({
      ok: false,
      fieldErrors: { capacity: CAPACITY_ERROR },
    });
  });
});

describe("a session's times", () => {
  it("ends its duration after it starts", () => {
    expect(sessionEndsAt(session()).getTime()).toBe(new Date(Date.UTC(2026, 11, 20, 18, 45)).getTime());
  });

  it("has started from its start time onwards", () => {
    expect(hasStarted(session(), BEFORE_START)).toBe(false);
    expect(hasStarted(session(), START)).toBe(true);
  });

  it("shows only the end time when it ends on the day it starts", () => {
    expect(formatEnd(START, sessionEndsAt(session()))).toBe("18:45");
    expect(formatEnd(new Date(Date.UTC(2026, 11, 20, 23, 30)), new Date(Date.UTC(2026, 11, 21, 0, 15)))).toContain("21 Dec 2026");
  });

  it("are listed earliest first", () => {
    const later = session({ id: "8f1c1f2e-8a5b-4c1d-9e2f-0a1b2c3d4e5f", coach: "Later", startsAt: new Date(Date.UTC(2026, 11, 21, 9, 0)).toISOString() });
    const earlier = session({ id: "9f1c1f2e-8a5b-4c1d-9e2f-0a1b2c3d4e5f", coach: "Earlier", startsAt: new Date(Date.UTC(2026, 11, 19, 9, 0)).toISOString() });
    expect(sortByStart([later, session(), earlier]).map((s) => s.coach)).toEqual(["Earlier", "Ana", "Later"]);
  });
});

describe("editSession before the session starts", () => {
  const context = { now: BEFORE_START, ...NO_BOOKINGS };

  it("changes the coach, start time and capacity together", () => {
    const result = editSession(session(), { coach: " Ben ", startsAt: "2026-12-21T09:00", capacity: "25" }, context);
    expect(result).toEqual({
      ok: true,
      session: session({ coach: "Ben", startsAt: new Date(Date.UTC(2026, 11, 21, 9, 0)).toISOString(), capacity: 25 }),
    });
  });

  it("refuses moving the start into the past and a capacity below 1", () => {
    expect(editSession(session(), { coach: "Ana", startsAt: "2026-12-20T17:00", capacity: "0" }, context)).toEqual({
      ok: false,
      fieldErrors: { startsAt: "Choose a start time in the future", capacity: CAPACITY_ERROR },
    });
  });

  it("refuses an empty coach", () => {
    expect(editSession(session(), { coach: " ", startsAt: "2026-12-20T18:00", capacity: "20" }, context)).toEqual({
      ok: false,
      fieldErrors: { coach: "Enter the coach's name" },
    });
  });
});

describe("editSession once the session has started", () => {
  const context = { now: START, ...NO_BOOKINGS };

  it("still changes the coach, also when the start and capacity are not sent", () => {
    expect(editSession(session(), { coach: "Ben", startsAt: null, capacity: null }, context)).toEqual({
      ok: true,
      session: session({ coach: "Ben" }),
    });
    expect(editSession(session(), { coach: "Ben", startsAt: "2026-12-20T18:00", capacity: "20" }, context)).toEqual({
      ok: true,
      session: session({ coach: "Ben" }),
    });
  });

  it("refuses changes to the start time and capacity", () => {
    expect(editSession(session(), { coach: "Ben", startsAt: "2026-12-21T09:00", capacity: "5" }, context)).toEqual({
      ok: false,
      fieldErrors: {
        startsAt: "The session has started, so its start time can't change",
        capacity: "The session has started, so its capacity can't change",
      },
    });
  });

  it("applies from the start time even after the session has ended", () => {
    const afterEnd = { now: new Date(Date.UTC(2026, 11, 21, 9, 0)), ...NO_BOOKINGS };
    expect(editSession(session(), { coach: "Ben", capacity: "21" }, afterEnd)).toEqual({
      ok: false,
      fieldErrors: { capacity: "The session has started, so its capacity can't change" },
    });
  });
});

describe("editSession once members are booked", () => {
  const twoBooked = { now: BEFORE_START, bookedCount: 2, hasAnyBooking: true };

  it("refuses a capacity below the number booked but allows exactly that many", () => {
    expect(editSession(session(), { coach: "Ana", capacity: "1" }, twoBooked)).toEqual({
      ok: false,
      fieldErrors: { capacity: "2 members are booked, so the capacity can't go below 2" },
    });
    expect(editSession(session(), { coach: "Ana", capacity: "2" }, twoBooked)).toEqual({ ok: true, session: session({ capacity: 2 }) });
  });

  it("refuses to move the start once the session has any booking, even a cancelled one", () => {
    const cancelledOnly = { now: BEFORE_START, bookedCount: 0, hasAnyBooking: true };
    expect(editSession(session(), { coach: "Ana", startsAt: "2026-12-21T09:00" }, cancelledOnly)).toEqual({
      ok: false,
      fieldErrors: { startsAt: "This session has bookings, so its start time can't change" },
    });
    expect(editSession(session(), { coach: "Ben", startsAt: "2026-12-20T18:00" }, cancelledOnly)).toEqual({
      ok: true,
      session: session({ coach: "Ben" }),
    });
  });

  it("keeps a capacity below the number booked that was already stored when it is not changed", () => {
    expect(editSession(session({ capacity: 1 }), { coach: "Ben", capacity: "1" }, twoBooked)).toEqual({
      ok: true,
      session: session({ capacity: 1, coach: "Ben" }),
    });
  });
});

describe("cancelSessionAt", () => {
  it("marks a session cancelled at the given moment", () => {
    const result = cancelSessionAt(session(), BEFORE_START);
    expect(result).toEqual({ ok: true, session: session({ cancelledAt: BEFORE_START.toISOString() }) });
    expect(result.ok && isCancelled(result.session)).toBe(true);
    expect(isCancelled(session())).toBe(false);
  });

  it("refuses a session that is already cancelled or has started", () => {
    expect(cancelSessionAt(session({ cancelledAt: BEFORE_START.toISOString() }), BEFORE_START)).toEqual({ ok: false, reason: "already-cancelled" });
    expect(cancelSessionAt(session(), START)).toEqual({ ok: false, reason: "started" });
  });

  it("reads sessions stored before cancelling existed as not cancelled", () => {
    const stored = Object.fromEntries(Object.entries(session()).filter(([key]) => key !== "cancelledAt"));
    expect(stored).not.toHaveProperty("cancelledAt");
    expect(isCancelled(Session.parse(stored))).toBe(false);
  });
});
