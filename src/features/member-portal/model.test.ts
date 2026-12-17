import { describe, expect, it } from "vitest";
import type { BookingRefusal, WaitlistRefusal } from "@/features/bookings";
import { availabilityLabel, bookingCancellationResult, bookingRefusalForMember, isUpcoming, leavesSchedule, yourPlaceLabel, scheduleChoiceResult, signedInMemberId, waitlistLeaveResult, waitlistPositionLabel, waitlistRefusalForMember } from "./model";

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

describe("schedule labels", () => {
  it("shows spots left, or how many are waiting once full", () => {
    expect(availabilityLabel({ cancelled: false }, { spotsLeft: 2, waiting: 0 })).toBe("2 spots left");
    expect(availabilityLabel({ cancelled: false }, { spotsLeft: 1, waiting: 0 })).toBe("1 spot left");
    expect(availabilityLabel({ cancelled: false }, { spotsLeft: 0, waiting: 0 })).toBe("Full, 0 waiting");
    expect(availabilityLabel({ cancelled: false }, { spotsLeft: 0, waiting: 3 })).toBe("Full, 3 waiting");
    expect(availabilityLabel({ cancelled: true }, { spotsLeft: 4, waiting: 0 })).toBe("Cancelled");
  });

  it("tells the member their own place", () => {
    expect(yourPlaceLabel({ kind: "booked" })).toBe("You're booked");
    expect(yourPlaceLabel({ kind: "waiting", position: 2 })).toBe("You're on the waitlist, position 2");
    expect(yourPlaceLabel({ kind: "none" })).toBeUndefined();
  });

  it("counts a session as upcoming only until it starts", () => {
    const startsAt = new Date("2026-12-19T10:00:00Z");
    const session = { startsAt, capacity: 2, cancelled: false };
    expect(isUpcoming(session, new Date("2026-12-17T09:00:00Z"))).toBe(true);
    expect(isUpcoming(session, startsAt)).toBe(false);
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

describe("managing my bookings", () => {
  it("warns about the credit only for a late cancellation that used one", () => {
    expect(bookingCancellationResult({ status: "needs-late-confirmation", usedCredit: true })).toEqual({
      status: "confirm",
      message: "It's less than 12 hours before the session, so this is a late cancellation. You'll lose 1 credit.",
    });
    expect(bookingCancellationResult({ status: "needs-late-confirmation", usedCredit: false })).toEqual({
      status: "confirm",
      message: "It's less than 12 hours before the session, so this will count as a late cancellation.",
    });
    expect(bookingCancellationResult({ status: "cancelled" })).toEqual({ status: "done" });
  });

  it("refuses in words that never name another member", () => {
    expect(bookingCancellationResult({ status: "refused", reason: "not-yours" })).toEqual({ status: "refused", message: "You can only cancel your own bookings." });
    expect(bookingCancellationResult({ status: "refused", reason: "not-booked" })).toEqual({ status: "refused", message: "This booking is already cancelled." });
    expect(bookingCancellationResult({ status: "refused", reason: "session-started" })).toEqual({
      status: "refused",
      message: "This session has started, so the booking can't be cancelled.",
    });
    expect(waitlistLeaveResult({ status: "refused", reason: "not-yours" })).toEqual({ status: "refused", message: "You can only leave your own waitlist places." });
    expect(waitlistLeaveResult({ status: "refused", reason: "left" })).toEqual({ status: "refused", message: "You've already left this waitlist." });
    expect(waitlistLeaveResult({ status: "left" })).toEqual({ status: "done" });
  });

  it("shows a waitlist position", () => {
    expect(waitlistPositionLabel(2)).toBe("Position 2 on the waitlist");
  });
});
