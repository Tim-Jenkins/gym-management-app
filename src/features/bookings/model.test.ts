import { describe, expect, it } from "vitest";
import { Booking, bookedCount, cancellationStatus, cutoffFor, entitlementLabel, hasAnyBooking, refusalMessage, spotRefusal, withdraw } from "./model";

const SESSION_ID = "7f1c1f2e-8a5b-4c1d-9e2f-0a1b2c3d4e5f";
const OTHER_SESSION_ID = "8f1c1f2e-8a5b-4c1d-9e2f-0a1b2c3d4e5f";
const MARY = "1f1c1f2e-8a5b-4c1d-9e2f-0a1b2c3d4e5f";
const ADA = "2f1c1f2e-8a5b-4c1d-9e2f-0a1b2c3d4e5f";
const PACK_ID = "a1111111-8a5b-4c1d-9e2f-0a1b2c3d4e5f";
const START = new Date(2026, 11, 20, 18, 0);
const CUTOFF = new Date(2026, 11, 20, 6, 0);
const JUST_BEFORE_CUTOFF = new Date(CUTOFF.getTime() - 1);
const BOOKED_AT = new Date(2026, 11, 15, 12, 0);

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
