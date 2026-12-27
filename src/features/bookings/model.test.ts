import { describe, expect, it } from "vitest";
import {
  Booking,
  BookingId,
  bookedCount,
  bookingsCountLabel,
  cancellationStatus,
  cancelledByLastDay,
  clearWaitlist,
  cutoffFor,
  type Entitlement,
  entitlementLabel,
  hasAnyBooking,
  leaveWaitlist,
  leaveWaitlistRefusalMessage,
  cancellationRefusal,
  cancellationRefusalMessage,
  memberBookings,
  memberCancellationRefusal,
  memberPlace,
  promoteFromWaitlist,
  refusalMessage,
  spotRefusal,
  WaitlistEntry,
  waitingFor,
  waitlistRefusal,
  waitlistRefusalMessage,
  withdraw,
} from "./model";

const SESSION_ID = "7f1c1f2e-8a5b-4c1d-9e2f-0a1b2c3d4e5f";
const OTHER_SESSION_ID = "8f1c1f2e-8a5b-4c1d-9e2f-0a1b2c3d4e5f";
const MARY = "1f1c1f2e-8a5b-4c1d-9e2f-0a1b2c3d4e5f";
const ADA = "2f1c1f2e-8a5b-4c1d-9e2f-0a1b2c3d4e5f";
const PACK_ID = "a1111111-8a5b-4c1d-9e2f-0a1b2c3d4e5f";
const START = new Date(Date.UTC(2026, 11, 20, 18, 0));
const CUTOFF = new Date(Date.UTC(2026, 11, 20, 6, 0));
const JUST_BEFORE_CUTOFF = new Date(CUTOFF.getTime() - 1);
const BOOKED_AT = new Date(Date.UTC(2026, 11, 15, 12, 0));

let nextId = 0;
function booking(overrides: Partial<Record<keyof Booking, unknown>> = {}): Booking {
  nextId += 1;
  return Booking.parse({
    id: `b${String(nextId).padStart(7, "0")}-8a5b-4c1d-9e2f-0a1b2c3d4e5f`,
    sessionId: SESSION_ID,
    memberId: MARY,
    entitlement: { kind: "credit", packId: PACK_ID },
    status: "booked",
    bookedAt: BOOKED_AT.toISOString(),
    cancelledAt: null,
    ...overrides,
  });
}

const session = { id: SESSION_ID, startsAt: START, capacity: 2, cancelled: false };

describe("the cutoff", () => {
  it("is exactly 12 hours before the start", () => {
    expect(cutoffFor(START).getTime()).toBe(CUTOFF.getTime());
  });

  it("makes a cancellation before it Cancelled and one at or after it Late-cancelled", () => {
    expect(cancellationStatus(START, BOOKED_AT)).toBe("cancelled");
    expect(cancellationStatus(START, JUST_BEFORE_CUTOFF)).toBe("cancelled");
    expect(cancellationStatus(START, CUTOFF)).toBe("late-cancelled");
    expect(cancellationStatus(START, new Date(CUTOFF.getTime() + 1))).toBe("late-cancelled");
    expect(cancellationStatus(START, START)).toBe("late-cancelled");
  });
});

describe("spotRefusal", () => {
  it("lets a member into a session with a free spot before it starts", () => {
    expect(spotRefusal(session, MARY, [booking({ memberId: ADA })], BOOKED_AT)).toBeUndefined();
  });

  it("refuses a cancelled session", () => {
    expect(spotRefusal({ ...session, cancelled: true }, MARY, [], BOOKED_AT)).toBe("session-cancelled");
  });

  it("refuses from the start time on", () => {
    expect(spotRefusal(session, MARY, [], new Date(START.getTime() - 1))).toBeUndefined();
    expect(spotRefusal(session, MARY, [], START)).toBe("session-started");
  });

  it("refuses a member who is already booked, but not one whose booking was cancelled", () => {
    expect(spotRefusal(session, MARY, [booking()], BOOKED_AT)).toBe("already-booked");
    expect(spotRefusal(session, MARY, [booking({ status: "cancelled" }), booking({ status: "late-cancelled" })], BOOKED_AT)).toBeUndefined();
    expect(spotRefusal(session, MARY, [booking({ sessionId: OTHER_SESSION_ID })], BOOKED_AT)).toBeUndefined();
  });

  it("refuses a full session, counting only Booked bookings on this session", () => {
    const full = [booking({ memberId: ADA }), booking({ memberId: "3f1c1f2e-8a5b-4c1d-9e2f-0a1b2c3d4e5f" })];
    expect(spotRefusal(session, MARY, full, BOOKED_AT)).toBe("session-full");
    const freedUp = [booking({ memberId: ADA }), booking({ memberId: "3f1c1f2e-8a5b-4c1d-9e2f-0a1b2c3d4e5f", status: "cancelled" })];
    expect(spotRefusal(session, MARY, freedUp, BOOKED_AT)).toBeUndefined();
    expect(spotRefusal(session, MARY, [...freedUp, booking({ memberId: ADA, sessionId: OTHER_SESSION_ID })], BOOKED_AT)).toBeUndefined();
  });
});

describe("counting bookings", () => {
  it("counts Booked bookings on the session and notices any booking at all", () => {
    const bookings = [booking(), booking({ memberId: ADA, status: "late-cancelled" }), booking({ sessionId: OTHER_SESSION_ID })];
    expect(bookedCount(bookings, SESSION_ID)).toBe(1);
    expect(hasAnyBooking(bookings, SESSION_ID)).toBe(true);
    expect(hasAnyBooking([booking({ status: "cancelled" })], SESSION_ID)).toBe(true);
    expect(hasAnyBooking(bookings, "9f1c1f2e-8a5b-4c1d-9e2f-0a1b2c3d4e5f")).toBe(false);
  });
});

describe("withdraw", () => {
  it("returns a credit to its pack when cancelled before the cutoff", () => {
    const result = withdraw(booking(), "cancelled", JUST_BEFORE_CUTOFF);
    expect(result.ok && result.refundPackId).toBe(PACK_ID);
    expect(result.ok && result.booking.status).toBe("cancelled");
    expect(result.ok && result.booking.cancelledAt).toBe(JUST_BEFORE_CUTOFF.toISOString());
  });

  it("forfeits the credit when late-cancelled", () => {
    const result = withdraw(booking(), "late-cancelled", CUTOFF);
    expect(result.ok && result.refundPackId).toBeUndefined();
    expect(result.ok && result.booking.status).toBe("late-cancelled");
  });

  it("returns nothing for a membership booking", () => {
    const result = withdraw(booking({ entitlement: { kind: "membership" } }), "cancelled", JUST_BEFORE_CUTOFF);
    expect(result.ok && result.refundPackId).toBeUndefined();
  });

  it("refuses a booking that is no longer Booked, so a credit is never returned twice", () => {
    expect(withdraw(booking({ status: "cancelled" }), "cancelled", BOOKED_AT)).toEqual({ ok: false, reason: "not-booked" });
    expect(withdraw(booking({ status: "late-cancelled" }), "cancelled", BOOKED_AT)).toEqual({ ok: false, reason: "not-booked" });
  });
});

describe("labels", () => {
  it("say what each booking used and what happened to the credit", () => {
    expect(entitlementLabel(booking({ entitlement: { kind: "membership" }, status: "late-cancelled" }))).toBe("Membership");
    expect(entitlementLabel(booking())).toBe("1 credit used");
    expect(entitlementLabel(booking({ status: "cancelled" }))).toBe("Credit returned");
    expect(entitlementLabel(booking({ status: "late-cancelled" }))).toBe("Credit forfeited");
  });

  it("say why a booking is refused", () => {
    expect(refusalMessage("no-entitlement", "Nell")).toBe("Nell has no active membership and no credits left, so they can't be booked.");
    expect(refusalMessage("already-booked", "Mia")).toBe("Mia is already booked into this session.");
  });
});

const CARL = "3f1c1f2e-8a5b-4c1d-9e2f-0a1b2c3d4e5f";
const NELL = "4f1c1f2e-8a5b-4c1d-9e2f-0a1b2c3d4e5f";
const PAM = "5f1c1f2e-8a5b-4c1d-9e2f-0a1b2c3d4e5f";
const LATER = new Date(Date.UTC(2026, 11, 16, 9, 0));

function waiting(memberId: string, overrides: Partial<Record<keyof WaitlistEntry, unknown>> = {}): WaitlistEntry {
  nextId += 1;
  return WaitlistEntry.parse({
    id: `c${String(nextId).padStart(7, "0")}-8a5b-4c1d-9e2f-0a1b2c3d4e5f`,
    sessionId: SESSION_ID,
    memberId,
    status: "waiting",
    joinedAt: BOOKED_AT.toISOString(),
    leftAt: null,
    ...overrides,
  });
}

function newBookingId(): BookingId {
  nextId += 1;
  return BookingId.parse(`d${String(nextId).padStart(7, "0")}-8a5b-4c1d-9e2f-0a1b2c3d4e5f`);
}

function entitlements(byMember: Record<string, Entitlement | undefined>) {
  const asked: string[] = [];
  return {
    asked,
    claim: (memberId: string) => {
      asked.push(memberId);
      return Promise.resolve(byMember[memberId]);
    },
  };
}

const credit: Entitlement = { kind: "credit", packId: PACK_ID };
const membership: Entitlement = { kind: "membership" };
const full = [booking({ memberId: MARY }), booking({ memberId: ADA })];

describe("joining the waitlist", () => {
  it("is allowed only when the session is full", () => {
    expect(waitlistRefusal(session, CARL, full, [], BOOKED_AT)).toBeUndefined();
    expect(waitlistRefusal(session, CARL, [booking({ memberId: ADA })], [], BOOKED_AT)).toBe("session-not-full");
  });

  it("is refused for a member already booked or already waiting, but not one who left the waitlist", () => {
    expect(waitlistRefusal(session, MARY, full, [], BOOKED_AT)).toBe("already-booked");
    expect(waitlistRefusal(session, CARL, full, [waiting(CARL)], BOOKED_AT)).toBe("already-waitlisted");
    expect(waitlistRefusal(session, CARL, full, [waiting(CARL, { status: "removed-no-entitlement" }), waiting(CARL, { status: "promoted" })], BOOKED_AT)).toBeUndefined();
    expect(waitlistRefusal(session, CARL, full, [waiting(CARL, { sessionId: OTHER_SESSION_ID })], BOOKED_AT)).toBeUndefined();
  });

  it("is refused for a cancelled or started session", () => {
    expect(waitlistRefusal({ ...session, cancelled: true }, CARL, full, [], BOOKED_AT)).toBe("session-cancelled");
    expect(waitlistRefusal(session, CARL, full, [], START)).toBe("session-started");
  });

  it("says why it was refused", () => {
    expect(waitlistRefusalMessage("already-waitlisted", "Dan")).toBe("Dan is already on the waitlist.");
    expect(waitlistRefusalMessage("session-not-full", "Carl")).toBe("This session has a free spot, so book Carl instead.");
    expect(waitlistRefusalMessage("already-booked", "Mia")).toBe("Mia is already booked into this session.");
  });
});

describe("promotion", () => {
  const oneFree = [booking({ memberId: MARY }), booking({ memberId: ADA, status: "cancelled" })];

  it("books the first member waiting, in join order, on the entitlement they have at that moment", async () => {
    const waitlist = [waiting(CARL), waiting(NELL), waiting(PAM)];
    const { claim, asked } = entitlements({ [CARL]: credit, [NELL]: credit, [PAM]: membership });
    const result = await promoteFromWaitlist({ session, bookings: oneFree, waitlist, now: LATER, claim, newBookingId });
    expect(asked).toEqual([CARL]);
    expect(result.promoted.map((b) => [b.memberId, b.entitlement, b.status, b.bookedAt])).toEqual([[CARL, credit, "booked", LATER.toISOString()]]);
    expect(bookedCount(result.bookings, SESSION_ID)).toBe(2);
    expect(waitingFor(result.waitlist, SESSION_ID).map((e) => e.memberId)).toEqual([NELL, PAM]);
    expect(result.waitlist.find((e) => e.memberId === CARL)?.status).toBe("promoted");
  });

  it("removes a member with no entitlement and tries the next one", async () => {
    const waitlist = [waiting(NELL), waiting(CARL), waiting(PAM)];
    const { claim, asked } = entitlements({ [CARL]: credit, [PAM]: membership });
    const result = await promoteFromWaitlist({ session, bookings: oneFree, waitlist, now: LATER, claim, newBookingId });
    expect(asked).toEqual([NELL, CARL]);
    expect(result.promoted.map((b) => b.memberId)).toEqual([CARL]);
    expect(result.removed.map((e) => [e.memberId, e.status, e.leftAt])).toEqual([[NELL, "removed-no-entitlement", LATER.toISOString()]]);
    expect(waitingFor(result.waitlist, SESSION_ID).map((e) => e.memberId)).toEqual([PAM]);
  });

  it("fills as many spots as are free and no more", async () => {
    const waitlist = [waiting(CARL), waiting(NELL), waiting(PAM)];
    const { claim } = entitlements({ [CARL]: credit, [NELL]: credit, [PAM]: membership });
    const raised = { ...session, capacity: 4 };
    const result = await promoteFromWaitlist({ session: raised, bookings: full, waitlist, now: LATER, claim, newBookingId });
    expect(result.promoted.map((b) => b.memberId)).toEqual([CARL, NELL]);
    expect(bookedCount(result.bookings, SESSION_ID)).toBe(4);
    const again = await promoteFromWaitlist({ session: raised, bookings: result.bookings, waitlist: result.waitlist, now: LATER, claim, newBookingId });
    expect(again.promoted).toEqual([]);
    expect(waitingFor(again.waitlist, SESSION_ID).map((e) => e.memberId)).toEqual([PAM]);
  });

  it("promotes no one when the session is full, has started or is cancelled", async () => {
    const waitlist = [waiting(CARL)];
    const { claim, asked } = entitlements({ [CARL]: credit });
    for (const [facts, bookings, now] of [
      [session, full, LATER],
      [session, oneFree, START],
      [{ ...session, cancelled: true }, oneFree, LATER],
    ] as const) {
      const result = await promoteFromWaitlist({ session: facts, bookings, waitlist, now, claim, newBookingId });
      expect(result.promoted).toEqual([]);
      expect(result.waitlist).toEqual(waitlist);
    }
    expect(asked).toEqual([]);
  });

  it("never books a waiting member twice when they already hold a Booked booking, and marks them promoted", async () => {
    const bookings = [booking({ memberId: MARY }), booking({ memberId: CARL }), booking({ memberId: ADA, status: "cancelled" })];
    const waitlist = [waiting(CARL), waiting(NELL)];
    const { claim, asked } = entitlements({ [CARL]: credit, [NELL]: credit });
    const raised = { ...session, capacity: 3 };
    const result = await promoteFromWaitlist({ session: raised, bookings, waitlist, now: LATER, claim, newBookingId });
    expect(asked).toEqual([NELL]);
    expect(result.promoted.map((b) => b.memberId)).toEqual([NELL]);
    expect(result.bookings.filter((b) => b.memberId === CARL && b.status === "booked")).toHaveLength(1);
    expect(result.waitlist.map((e) => e.status)).toEqual(["promoted", "promoted"]);
  });

  it("leaves other sessions' waitlists alone", async () => {
    const waitlist = [waiting(CARL, { sessionId: OTHER_SESSION_ID }), waiting(NELL)];
    const { claim } = entitlements({ [CARL]: credit, [NELL]: credit });
    const result = await promoteFromWaitlist({ session, bookings: oneFree, waitlist, now: LATER, claim, newBookingId });
    expect(result.promoted.map((b) => b.memberId)).toEqual([NELL]);
    expect(result.waitlist[0]).toEqual(waitlist[0]);
  });
});

describe("cancelling a session's waitlist", () => {
  it("clears everyone still waiting on that session only", () => {
    const waitlist = [waiting(CARL), waiting(NELL, { status: "promoted" }), waiting(PAM, { sessionId: OTHER_SESSION_ID })];
    const result = clearWaitlist(waitlist, SESSION_ID, LATER);
    expect(result.cleared).toBe(1);
    expect(result.waitlist.map((e) => e.status)).toEqual(["cleared", "promoted", "waiting"]);
    expect(waitingFor(result.waitlist, SESSION_ID)).toEqual([]);
  });
});

describe("leaving a waitlist", () => {
  it("takes a waiting member off, keeping everyone else in order", () => {
    const nell = waiting(NELL);
    const waitlist = [waiting(CARL), nell, waiting(PAM)];
    const result = leaveWaitlist(nell, LATER);
    if (!result.ok) throw new Error(`refused: ${result.reason}`);
    expect([result.entry.status, result.entry.leftAt]).toEqual(["left", LATER.toISOString()]);
    const after = waitlist.map((entry) => (entry.id === result.entry.id ? result.entry : entry));
    expect(waitingFor(after, SESSION_ID).map((e) => e.memberId)).toEqual([CARL, PAM]);
  });

  it("is refused for a member who is no longer waiting", () => {
    for (const status of ["promoted", "removed-no-entitlement", "cleared", "left"] as const) {
      expect(leaveWaitlist(waiting(CARL, { status }), LATER)).toEqual({ ok: false, reason: status });
    }
  });

  it("is skipped by the next promotion", async () => {
    const left = leaveWaitlist(waiting(CARL), LATER);
    if (!left.ok) throw new Error(`refused: ${left.reason}`);
    const { claim, asked } = entitlements({ [CARL]: credit, [NELL]: credit });
    const result = await promoteFromWaitlist({
      session,
      bookings: [booking({ memberId: MARY })],
      waitlist: [left.entry, waiting(NELL)],
      now: LATER,
      claim,
      newBookingId,
    });
    expect(asked).toEqual([NELL]);
    expect(result.promoted.map((b) => b.memberId)).toEqual([NELL]);
  });

  it("says why it was refused", () => {
    expect(leaveWaitlistRefusalMessage("promoted", "Ola")).toBe("Ola has already been promoted from the waitlist, so they can't be removed.");
    expect(leaveWaitlistRefusalMessage("cleared", "Nell")).toBe("Nell is no longer waiting: the session was cancelled and its waitlist cleared.");
  });
});

describe("cancelledByLastDay", () => {
  const dates = new Map([
    [SESSION_ID, "2026-12-20"],
    [OTHER_SESSION_ID, "2026-12-21"],
  ]);
  const sessionDate = (sessionId: string) => dates.get(sessionId);

  const membership = { kind: "membership" };

  it("picks the member's Booked membership bookings on sessions after the last day", () => {
    const onLastDay = booking({ sessionId: SESSION_ID, entitlement: membership });
    const after = booking({ sessionId: OTHER_SESSION_ID, entitlement: membership });
    const withCredit = booking({ sessionId: OTHER_SESSION_ID, entitlement: { kind: "credit", packId: PACK_ID } });
    const alreadyCancelled = booking({ sessionId: OTHER_SESSION_ID, entitlement: membership, status: "cancelled", cancelledAt: BOOKED_AT.toISOString() });
    const someoneElse = booking({ sessionId: OTHER_SESSION_ID, entitlement: membership, memberId: ADA });
    const all = [onLastDay, after, withCredit, alreadyCancelled, someoneElse];
    expect(cancelledByLastDay(all, MARY, "2026-12-20", sessionDate)).toEqual([after]);
    expect(cancelledByLastDay(all, MARY, "2026-12-19", sessionDate)).toEqual([onLastDay, after]);
    expect(cancelledByLastDay(all, MARY, "2026-12-21", sessionDate)).toEqual([]);
  });

  it("counts bookings in words", () => {
    expect(bookingsCountLabel(0)).toBe("0 bookings");
    expect(bookingsCountLabel(1)).toBe("1 booking");
    expect(bookingsCountLabel(3)).toBe("3 bookings");
  });
});

describe("memberPlace", () => {
  const now = new Date("2026-12-17T09:00:00Z");
  const session = { id: "5a9b1c2d-0000-4000-8000-000000000001", startsAt: new Date("2026-12-19T10:00:00Z"), capacity: 2, cancelled: false };
  const me = "5a9b1c2d-0000-4000-8000-0000000000aa";
  const other = "5a9b1c2d-0000-4000-8000-0000000000bb";
  const third = "5a9b1c2d-0000-4000-8000-0000000000cc";

  function held(memberId: string, status: Booking["status"] = "booked"): Booking {
    return Booking.parse({
      id: crypto.randomUUID(),
      sessionId: session.id,
      memberId,
      entitlement: { kind: "membership" },
      status,
      bookedAt: now.toISOString(),
      cancelledAt: status === "booked" ? null : now.toISOString(),
    });
  }

  function waits(memberId: string): WaitlistEntry {
    return WaitlistEntry.parse({ id: crypto.randomUUID(), sessionId: session.id, memberId, status: "waiting", joinedAt: now.toISOString(), leftAt: null });
  }

  it("offers booking and counts spots left, ignoring cancelled bookings", () => {
    expect(memberPlace(session, me, [held(other, "cancelled")], [], now)).toEqual({ spotsLeft: 2, waiting: 0, yours: { kind: "none" }, offer: "book" });
  });

  it("offers a booked member nothing more", () => {
    expect(memberPlace(session, me, [held(me)], [], now)).toEqual({ spotsLeft: 1, waiting: 0, yours: { kind: "booked" }, offer: "none" });
  });

  it("offers the waitlist on a full session", () => {
    expect(memberPlace(session, me, [held(other), held(third)], [waits(third)], now)).toEqual({ spotsLeft: 0, waiting: 1, yours: { kind: "none" }, offer: "waitlist" });
  });

  it("gives a waiting member their position and no second offer", () => {
    expect(memberPlace(session, me, [held(other), held(third)], [waits(other), waits(me)], now)).toEqual({
      spotsLeft: 0,
      waiting: 2,
      yours: { kind: "waiting", position: 2 },
      offer: "none",
    });
  });

  it("offers nothing on a cancelled or started session", () => {
    expect(memberPlace({ ...session, cancelled: true }, me, [], [], now).offer).toBe("none");
    expect(memberPlace(session, me, [], [], session.startsAt).offer).toBe("none");
  });
});

describe("a member's own bookings", () => {
  const NOW = new Date(Date.UTC(2026, 11, 18, 12, 0));
  const later = { id: SESSION_ID, startsAt: START, capacity: 1, cancelled: false };
  const earlier = { id: OTHER_SESSION_ID, startsAt: new Date(Date.UTC(2026, 11, 19, 9, 0)), capacity: 1, cancelled: false };
  const started = { id: "9f1c1f2e-8a5b-4c1d-9e2f-0a1b2c3d4e5f", startsAt: new Date(Date.UTC(2026, 11, 17, 9, 0)), capacity: 5, cancelled: false };
  const sessions = [later, earlier, started];
  const entry = (memberId: string, sessionId: string, status: WaitlistEntry["status"] = "waiting") =>
    WaitlistEntry.parse({ id: crypto.randomUUID(), sessionId, memberId, status, joinedAt: BOOKED_AT.toISOString(), leftAt: null });

  it("splits upcoming bookings, waitlist places with position, and past or cancelled bookings, never another member's", () => {
    const upcomingLater = booking({ sessionId: later.id });
    const upcomingEarlier = booking({ sessionId: earlier.id });
    const cancelled = booking({ sessionId: later.id, status: "cancelled", cancelledAt: BOOKED_AT.toISOString() });
    const attended = booking({ sessionId: started.id });
    const lateCancelled = booking({ sessionId: started.id, status: "late-cancelled", cancelledAt: BOOKED_AT.toISOString() });
    const adas = booking({ sessionId: earlier.id, memberId: ADA });
    const adaFirst = entry(ADA, later.id);
    const maryWaiting = entry(MARY, later.id);
    const maryLeft = entry(MARY, earlier.id, "left");
    const maryOnStarted = entry(MARY, started.id);

    const mine = memberBookings(MARY, sessions, [upcomingLater, upcomingEarlier, cancelled, attended, lateCancelled, adas], [adaFirst, maryWaiting, maryLeft, maryOnStarted], NOW);

    expect(mine.upcoming.map(({ booking: held }) => held.id)).toEqual([upcomingEarlier.id, upcomingLater.id]);
    expect(mine.waiting.map(({ entry: place, position }) => [place.id, position])).toEqual([[maryWaiting.id, 2]]);
    expect(mine.past.map(({ booking: held }) => held.id)).toEqual([cancelled.id, attended.id, lateCancelled.id]);
  });

  it("treats a booking as past once its session starts or is cancelled", () => {
    const onCancelled = booking({ sessionId: earlier.id });
    const mine = memberBookings(MARY, [{ ...earlier, cancelled: true }], [onCancelled], [], NOW);
    expect(mine.upcoming).toEqual([]);
    expect(mine.past.map(({ booking: held }) => held.id)).toEqual([onCancelled.id]);
    expect(memberBookings(MARY, [earlier], [onCancelled], [], earlier.startsAt).past).toHaveLength(1);
  });
});

describe("cancelling a booking, for staff and members alike", () => {
  it("is possible only while the booking is Booked and the session has not started", () => {
    expect(cancellationRefusal(booking(), START, new Date(START.getTime() - 1))).toBeUndefined();
    expect(cancellationRefusal(booking(), START, START)).toBe("session-started");
    expect(cancellationRefusal(booking({ status: "late-cancelled", cancelledAt: BOOKED_AT.toISOString() }), START, BOOKED_AT)).toBe("not-booked");
  });

  it("tells staff whose session has started", () => {
    expect(cancellationRefusalMessage("session-started", "Mia Lee")).toBe("Mia Lee's session has already started, so the booking can't be cancelled.");
    expect(cancellationRefusalMessage("not-booked", "Mia Lee")).toBe("This booking is already cancelled.");
  });
});

describe("a member cancelling a booking", () => {
  it("refuses another member's booking whatever else is true", () => {
    expect(memberCancellationRefusal(booking({ memberId: ADA }), MARY, START, BOOKED_AT, true)).toBe("not-yours");
  });

  it("refuses a booking that is no longer booked", () => {
    expect(memberCancellationRefusal(booking({ status: "cancelled", cancelledAt: BOOKED_AT.toISOString() }), MARY, START, BOOKED_AT, false)).toBe("not-booked");
  });

  it("refuses once the session has started, even with a late confirmation", () => {
    expect(memberCancellationRefusal(booking(), MARY, START, START, true)).toBe("session-started");
    expect(memberCancellationRefusal(booking(), MARY, START, new Date(START.getTime() - 1), true)).toBeUndefined();
  });

  it("asks to confirm only once the cutoff has passed, by the clock it is given", () => {
    expect(memberCancellationRefusal(booking(), MARY, START, JUST_BEFORE_CUTOFF, false)).toBeUndefined();
    expect(memberCancellationRefusal(booking(), MARY, START, CUTOFF, false)).toBe("needs-late-confirmation");
    expect(memberCancellationRefusal(booking(), MARY, START, CUTOFF, true)).toBeUndefined();
  });
});
