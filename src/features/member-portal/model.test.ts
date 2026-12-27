import { describe, expect, it } from "vitest";
import type { BookingRefusal, WaitlistRefusal } from "@/features/bookings";
import {
  availabilityLabel,
  bookingCancellationResult,
  creditsLeftLabel,
  lastDayPreviewMessage,
  lastDaySavedMessage,
  membershipRefusalForMember,
  packBoughtMessage,
  PORTAL_PAGES,
  unreadableDateMessage,
  bookingRefusalForMember, isUpcoming, leavesSchedule, yourPlaceLabel, scheduleChoiceResult, parseSignUp, waitlistLeaveResult, waitlistPositionLabel, waitlistRefusalForMember } from "./model";

describe("parseSignUp", () => {
  const valid = { name: "  Ada Lovelace ", email: "ADA@Example.com", password: "correct horse" };

  it("trims the name and lowercases the email, keeping the password exactly", () => {
    expect(parseSignUp(valid)).toEqual({ ok: true, value: { name: "Ada Lovelace", email: "ada@example.com", password: "correct horse" } });
  });

  it("reports one message per invalid field", () => {
    expect(parseSignUp({ name: "", email: "not-an-email", password: "short" })).toEqual({
      ok: false,
      fieldErrors: {
        name: "Enter your name",
        email: "Enter a valid email address",
        password: "Use at least 8 characters for your password",
      },
    });
  });

  it("asks for every field when the form sends nothing", () => {
    const result = parseSignUp({ name: null, email: null, password: null });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.fieldErrors).sort()).toEqual(["email", "name", "password"]);
  });

  it("accepts a 120-character name and explains why a longer one is rejected", () => {
    expect(parseSignUp({ ...valid, name: "A".repeat(120) }).ok).toBe(true);
    expect(parseSignUp({ ...valid, name: "A".repeat(121) })).toEqual({ ok: false, fieldErrors: { name: "Keep the name to 120 characters or fewer" } });
  });

  it("explains that a name with a NUL character can't be stored, instead of failing", () => {
    expect(parseSignUp({ ...valid, name: "Nul\u0000Byte" })).toEqual({ ok: false, fieldErrors: { name: "Remove the hidden character from the name" } });
  });

  it("accepts passwords from 8 to 128 characters", () => {
    expect(parseSignUp({ ...valid, password: "x".repeat(8) }).ok).toBe(true);
    expect(parseSignUp({ ...valid, password: "x".repeat(128) }).ok).toBe(true);
    expect(parseSignUp({ ...valid, password: "x".repeat(129) })).toEqual({
      ok: false,
      fieldErrors: { password: "Keep the password to 128 characters or fewer" },
    });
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

describe("my membership", () => {
  it("is in the portal nav", () => {
    expect(PORTAL_PAGES.map((page) => page.label)).toContain("Membership");
  });

  it("refuses in words addressed to the member", () => {
    expect(membershipRefusalForMember("has-membership", undefined)).toBe("You already have a membership. Switch its plan or end it instead.");
    expect(membershipRefusalForMember("same-plan", undefined)).toBe("You're already on this plan.");
    expect(membershipRefusalForMember("before-today", undefined)).toBe("Choose today or a later date.");
    expect(membershipRefusalForMember("before-start", "19 Dec 2026")).toBe("The last day can't be before your membership starts on 19 Dec 2026.");
  });

  it("tells a missing date from one that doesn't exist", () => {
    expect(unreadableDateMessage(null, "Choose a last day.")).toBe("Choose a last day.");
    expect(unreadableDateMessage("  ", "Choose a last day.")).toBe("Choose a last day.");
    expect(unreadableDateMessage("2030-02-30", "Choose a last day.")).toBe("2030-02-30 isn't a real date. Choose another.");
  });

  it("counts the bookings a last day cancels", () => {
    expect(lastDayPreviewMessage(1, "20 Dec 2026")).toBe("This cancels 1 booking after 20 Dec 2026.");
    expect(lastDayPreviewMessage(0, "20 Dec 2026")).toBe("This cancels 0 bookings after 20 Dec 2026.");
    expect(lastDaySavedMessage(2, "20 Dec 2026")).toBe("Your last day is 20 Dec 2026. Cancelled 2 bookings.");
  });

  it("shows credits left in a pack", () => {
    expect(creditsLeftLabel(1, { credits: 5 })).toBe("1 of 5 credits left");
    expect(creditsLeftLabel(1, { credits: 1 })).toBe("1 of 1 credit left");
    expect(packBoughtMessage(1)).toBe("You bought a pack of 1 credit.");
  });
});
