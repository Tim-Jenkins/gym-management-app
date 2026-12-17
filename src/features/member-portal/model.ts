import { z } from "zod";
import {
  type Booking,
  type BookingRefusal,
  bookedCount,
  isBooked,
  type SessionFacts,
  spotRefusal,
  type WaitlistEntry,
  type WaitlistRefusal,
  waitingFor,
  waitlistRefusal,
} from "@/features/bookings";
import { MemberId } from "@/features/members";

export const SIGNED_IN_MEMBER_COOKIE = "portal-member";

export const PORTAL_PATH = "/portal";
export const PORTAL_HOME_PATH = "/portal/home";
export const PORTAL_SCHEDULE_PATH = "/portal/schedule";

export const PORTAL_PAGES: readonly { readonly href: string; readonly label: string }[] = [
  { href: PORTAL_HOME_PATH, label: "Home" },
  { href: PORTAL_SCHEDULE_PATH, label: "Schedule" },
];

export function signedInMemberId(cookieValue: string | undefined): MemberId | undefined {
  const parsed = MemberId.safeParse(cookieValue);
  return parsed.success ? parsed.data : undefined;
}

export type ScheduleOffer = "book" | "waitlist" | "none";

export type YourPlace = { readonly kind: "booked" } | { readonly kind: "waiting"; readonly position: number } | { readonly kind: "none" };

export type ScheduleAvailability = {
  readonly availability: string;
  readonly yourPlace: YourPlace;
  readonly offer: ScheduleOffer;
};

function spotsLeftLabel(spotsLeft: number): string {
  return spotsLeft === 1 ? "1 spot left" : `${String(spotsLeft)} spots left`;
}

export function isUpcoming(session: SessionFacts, now: Date): boolean {
  return now < session.startsAt;
}

export function scheduleAvailability(
  session: SessionFacts & { readonly id: string },
  memberId: string,
  bookings: readonly Booking[],
  waitlist: readonly WaitlistEntry[],
  now: Date,
): ScheduleAvailability {
  const waiting = waitingFor(waitlist, session.id);
  const position = waiting.findIndex((entry) => entry.memberId === memberId) + 1;
  const booked = bookings.some((booking) => booking.sessionId === session.id && booking.memberId === memberId && isBooked(booking));
  const yourPlace: YourPlace = booked ? { kind: "booked" } : position > 0 ? { kind: "waiting", position } : { kind: "none" };
  const spotsLeft = Math.max(0, session.capacity - bookedCount(bookings, session.id));
  const availability = session.cancelled ? "Cancelled" : spotsLeft > 0 ? spotsLeftLabel(spotsLeft) : `Full, ${String(waiting.length)} waiting`;
  const offer: ScheduleOffer =
    spotRefusal(session, memberId, bookings, now) === undefined
      ? "book"
      : waitlistRefusal(session, memberId, bookings, waitlist, now) === undefined
        ? "waitlist"
        : "none";
  return { availability, yourPlace, offer };
}

export const ScheduleChoice = z.enum(["book", "waitlist"]);
export type ScheduleChoice = z.infer<typeof ScheduleChoice>;

export type ScheduleChoiceOutcome =
  | { readonly status: "booked"; readonly usedCredit: boolean }
  | { readonly status: "joined"; readonly position: number }
  | { readonly status: "refused"; readonly reason: BookingRefusal | WaitlistRefusal | "missing-session" };

export type ScheduleChoiceResult = { readonly status: "idle" } | { readonly status: "done" | "refused"; readonly message: string };

export const MISSING_SESSION_MESSAGE = "This session no longer exists.";

export function bookingRefusalForMember(refusal: BookingRefusal): string {
  switch (refusal) {
    case "session-cancelled":
      return "This session has been cancelled, so it can't be booked.";
    case "session-started":
      return "This session has started, so it can't be booked.";
    case "already-booked":
      return "You're already booked into this session.";
    case "session-full":
      return "This session is full. You can join the waitlist instead.";
    case "no-entitlement":
      return "You have no active membership and no credits left, so you can't book.";
  }
}

export function waitlistRefusalForMember(refusal: WaitlistRefusal): string {
  switch (refusal) {
    case "session-cancelled":
    case "session-started":
    case "already-booked":
      return bookingRefusalForMember(refusal);
    case "already-waitlisted":
      return "You're already on the waitlist.";
    case "session-not-full":
      return "This session has a free spot, so you can book it instead.";
  }
}

export function leavesSchedule(outcome: ScheduleChoiceOutcome): boolean {
  return outcome.status === "refused" && (outcome.reason === "session-started" || outcome.reason === "missing-session");
}

function refusalForMember(reason: BookingRefusal | WaitlistRefusal | "missing-session"): string {
  switch (reason) {
    case "missing-session":
      return MISSING_SESSION_MESSAGE;
    case "already-waitlisted":
    case "session-not-full":
      return waitlistRefusalForMember(reason);
    default:
      return bookingRefusalForMember(reason);
  }
}

export function scheduleChoiceResult(outcome: ScheduleChoiceOutcome): ScheduleChoiceResult {
  switch (outcome.status) {
    case "booked":
      return { status: "done", message: outcome.usedCredit ? "You're booked in, using 1 credit." : "You're booked in on your membership." };
    case "joined":
      return { status: "done", message: `You're on the waitlist at position ${String(outcome.position)}.` };
    case "refused":
      return { status: "refused", message: refusalForMember(outcome.reason) };
  }
}
