import { describe, expect, it } from "vitest";
import { Booking, type BookingRefusal, WaitlistEntry, type WaitlistRefusal } from "@/features/bookings";
import { bookingRefusalForMember, isUpcoming, leavesSchedule, scheduleAvailability, scheduleChoiceResult, signedInMemberId, waitlistRefusalForMember } from "./model";

describe("signedInMemberId", () => {
  it("reads a member id from the sign-in cookie", () => {
    const id = "5f0c7a0e-3b8e-4f8e-9a51-6f3d2c1b0a99";
    expect(signedInMemberId(id)).toBe(id);
  });

  it("treats a missing cookie as signed out", () => {
    expect(signedInMemberId(undefined)).toBeUndefined();
  });

  it("treats a cookie that is not a member id as signed out", () => {
    expect(signedInMemberId("not-a-member-id")).toBeUndefined();
    expect(signedInMemberId("")).toBeUndefined();
  });
});

describe("scheduleAvailability", () => {
  const now = new Date("2026-12-17T09:00:00Z");
  const session = { id: "5a9b1c2d-0000-4000-8000-000000000001", startsAt: new Date("2026-12-19T10:00:00Z"), capacity: 2, cancelled: false };
  const me = "5a9b1c2d-0000-4000-8000-0000000000aa";
  const other = "5a9b1c2d-0000-4000-8000-0000000000bb";
  const third = "5a9b1c2d-0000-4000-8000-0000000000cc";

  function booking(memberId: string, status: Booking["status"] = "booked"): Booking {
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

  function waiting(memberId: string): WaitlistEntry {
    return WaitlistEntry.parse({ id: crypto.randomUUID(), sessionId: session.id, memberId, status: "waiting", joinedAt: now.toISOString(), leftAt: null });
  }

  it("offers booking and counts spots left, ignoring cancelled bookings", () => {
    expect(scheduleAvailability(session, me, [booking(other, "cancelled")], [], now)).toEqual({ availability: "2 spots left", yourPlace: { kind: "none" }, offer: "book" });
    expect(scheduleAvailability(session, me, [booking(other)], [], now).availability).toBe("1 spot left");
  });

  it("shows a booked member their place and offers nothing more", () => {
    expect(scheduleAvailability(session, me, [booking(me)], [], now)).toEqual({ availability: "1 spot left", yourPlace: { kind: "booked" }, offer: "none" });
  });

  it("offers the waitlist on a full session and says how many are waiting", () => {
    expect(scheduleAvailability(session, me, [booking(other), booking(third)], [waiting(third)], now)).toEqual({
      availability: "Full, 1 waiting",
      yourPlace: { kind: "none" },
      offer: "waitlist",
    });
  });

  it("gives a waiting member their position and no second offer", () => {
    expect(scheduleAvailability(session, me, [booking(other), booking(third)], [waiting(other), waiting(me)], now)).toEqual({
      availability: "Full, 2 waiting",
      yourPlace: { kind: "waiting", position: 2 },
      offer: "none",
    });
  });

  it("offers nothing on a cancelled session", () => {
    expect(scheduleAvailability({ ...session, cancelled: true }, me, [], [], now)).toEqual({ availability: "Cancelled", yourPlace: { kind: "none" }, offer: "none" });
  });

  it("counts a session as upcoming only until it starts", () => {
    expect(isUpcoming(session, now)).toBe(true);
    expect(isUpcoming(session, session.startsAt)).toBe(false);
  });
});

describe("messages for the signed-in member", () => {
  it("never names a member", () => {
    const refusals: BookingRefusal[] = ["session-cancelled", "session-started", "already-booked", "session-full", "no-entitlement"];
    const waitlistRefusals: WaitlistRefusal[] = ["session-cancelled", "session-started", "already-booked", "already-waitlisted", "session-not-full"];
    expect(refusals.map(bookingRefusalForMember)).toEqual([
      "This session has been cancelled, so it can't be booked.",
      "This session has started, so it can't be booked.",
      "You're already booked into this session.",
      "This session is full. You can join the waitlist instead.",
      "You have no active membership and no credits left, so you can't book.",
    ]);
    expect(waitlistRefusals.map(waitlistRefusalForMember)).toEqual([
      "This session has been cancelled, so it can't be booked.",
      "This session has started, so it can't be booked.",
      "You're already booked into this session.",
      "You're already on the waitlist.",
      "This session has a free spot, so you can book it instead.",
    ]);
  });

  it("says how the booking was paid for and where on the waitlist the member is", () => {
    expect(scheduleChoiceResult({ status: "booked", usedCredit: true })).toEqual({ status: "done", message: "You're booked in, using 1 credit." });
    expect(scheduleChoiceResult({ status: "booked", usedCredit: false })).toEqual({ status: "done", message: "You're booked in on your membership." });
    expect(scheduleChoiceResult({ status: "joined", position: 3 })).toEqual({ status: "done", message: "You're on the waitlist at position 3." });
    expect(scheduleChoiceResult({ status: "refused", reason: "already-waitlisted" })).toEqual({ status: "refused", message: "You're already on the waitlist." });
    expect(scheduleChoiceResult({ status: "refused", reason: "missing-session" })).toEqual({ status: "refused", message: "This session no longer exists." });
  });

  it("keeps a refused session on screen when it has left the schedule, so its message stays visible", () => {
    expect(leavesSchedule({ status: "refused", reason: "session-started" })).toBe(true);
    expect(leavesSchedule({ status: "refused", reason: "missing-session" })).toBe(true);
    expect(leavesSchedule({ status: "refused", reason: "session-full" })).toBe(false);
    expect(leavesSchedule({ status: "booked", usedCredit: false })).toBe(false);
  });
});
