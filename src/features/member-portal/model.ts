import { z } from "zod";
import type { BookingRefusal, LeaveWaitlistRefusal, MemberPlace, SessionFacts, WaitlistRefusal } from "@/features/bookings";
import type { ClassPack } from "@/features/class-packs";
import { MemberEmail, MemberName, type MembershipChangeRefusal, type MembershipPlan } from "@/features/members";
import { AccountPassword } from "@/lib/account-password";

export const PORTAL_PATH = "/portal";
export const PORTAL_SIGN_UP_PATH = "/portal/sign-up";
export const PORTAL_HOME_PATH = "/portal/home";
export const PORTAL_SCHEDULE_PATH = "/portal/schedule";
export const PORTAL_BOOKINGS_PATH = "/portal/bookings";
export const PORTAL_MEMBERSHIP_PATH = "/portal/membership";

export const PORTAL_PAGES: readonly { readonly href: string; readonly label: string }[] = [
  { href: PORTAL_HOME_PATH, label: "Home" },
  { href: PORTAL_SCHEDULE_PATH, label: "Schedule" },
  { href: PORTAL_BOOKINGS_PATH, label: "My bookings" },
  { href: PORTAL_MEMBERSHIP_PATH, label: "Membership" },
];

const SignUpFields = z.object({ name: MemberName, email: MemberEmail, password: AccountPassword });
export type SignUp = z.infer<typeof SignUpFields>;
export type SignUpFieldErrors = Partial<Record<keyof SignUp, string>>;

export function parseSignUp(input: unknown): { readonly ok: true; readonly value: SignUp } | { readonly ok: false; readonly fieldErrors: SignUpFieldErrors } {
  const result = SignUpFields.safeParse(input);
  if (result.success) return { ok: true, value: result.data };
  const fieldErrors: SignUpFieldErrors = {};
  for (const issue of result.error.issues) {
    const field = SignUpFields.keyof().safeParse(issue.path[0]);
    if (field.success) fieldErrors[field.data] ??= issue.message;
  }
  return { ok: false, fieldErrors };
}

export type SignUpEntered = { readonly name: string; readonly email: string };

export type SignUpResult =
  | { readonly status: "idle" }
  | { readonly status: "invalid"; readonly fieldErrors: SignUpFieldErrors; readonly entered: SignUpEntered }
  | { readonly status: "duplicate"; readonly message: string; readonly entered: SignUpEntered };

export function enteredText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function duplicateEmailMessage(email: string): string {
  return `${email} already has an account. Sign in instead.`;
}

export type SignInResult = { readonly status: "idle" } | { readonly status: "refused"; readonly message: string; readonly enteredEmail: string };

export const SIGN_IN_REFUSED_MESSAGE = "That email and password don't match an account.";

export const SignInFields = z.object({ email: MemberEmail, password: z.string().min(1) });

function spotsLeftLabel(spotsLeft: number): string {
  return spotsLeft === 1 ? "1 spot left" : `${String(spotsLeft)} spots left`;
}

export function isUpcoming(session: SessionFacts, now: Date): boolean {
  return now < session.startsAt;
}

export function availabilityLabel(session: Pick<SessionFacts, "cancelled">, place: Pick<MemberPlace, "spotsLeft" | "waiting">): string {
  if (session.cancelled) return "Cancelled";
  return place.spotsLeft > 0 ? spotsLeftLabel(place.spotsLeft) : `Full, ${String(place.waiting)} waiting`;
}

export function yourPlaceLabel(yours: MemberPlace["yours"]): string | undefined {
  switch (yours.kind) {
    case "booked":
      return "You're booked";
    case "waiting":
      return `You're on the waitlist, position ${String(yours.position)}`;
    case "none":
      return undefined;
  }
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

export function waitlistPositionLabel(position: number): string {
  return `Position ${String(position)} on the waitlist`;
}

export const LATE_CONFIRMATION = "late";

export type MyBookingResult = { readonly status: "idle" | "done" } | { readonly status: "confirm" | "refused"; readonly message: string };

export type BookingCancellationOutcome =
  | { readonly status: "cancelled" }
  | { readonly status: "needs-late-confirmation"; readonly usedCredit: boolean }
  | { readonly status: "refused"; readonly reason: "missing" | "not-yours" | "not-booked" | "session-started" };

const LATE_WARNING = "It's less than 12 hours before the session, so this";

const cancellationRefusals: Record<Extract<BookingCancellationOutcome, { readonly status: "refused" }>["reason"], string> = {
  missing: "This booking no longer exists.",
  "not-yours": "You can only cancel your own bookings.",
  "not-booked": "This booking is already cancelled.",
  "session-started": "This session has started, so the booking can't be cancelled.",
};

export function bookingCancellationResult(outcome: BookingCancellationOutcome): MyBookingResult {
  switch (outcome.status) {
    case "cancelled":
      return { status: "done" };
    case "needs-late-confirmation":
      return {
        status: "confirm",
        message: outcome.usedCredit ? `${LATE_WARNING} is a late cancellation. You'll lose 1 credit.` : `${LATE_WARNING} will count as a late cancellation.`,
      };
    case "refused":
      return { status: "refused", message: cancellationRefusals[outcome.reason] };
  }
}

export type WaitlistLeaveOutcome = { readonly status: "left" } | { readonly status: "refused"; readonly reason: "missing" | "not-yours" | LeaveWaitlistRefusal };

const leaveRefusals: Record<Extract<WaitlistLeaveOutcome, { readonly status: "refused" }>["reason"], string> = {
  missing: "This waitlist place no longer exists.",
  "not-yours": "You can only leave your own waitlist places.",
  promoted: "A spot opened and you've been booked in, so you're no longer on the waitlist.",
  "removed-no-entitlement": "You were already taken off this waitlist: you had no active membership or credits when a spot opened.",
  cleared: "This session was cancelled, so its waitlist was cleared.",
  left: "You've already left this waitlist.",
};

export function waitlistLeaveResult(outcome: WaitlistLeaveOutcome): MyBookingResult {
  return outcome.status === "left" ? { status: "done" } : { status: "refused", message: leaveRefusals[outcome.reason] };
}

export const planName: Record<MembershipPlan, string> = { monthly: "Monthly", annual: "Annual" };

export type MembershipResult = { readonly status: "idle" } | { readonly status: "done" | "refused"; readonly message: string };

export type LastDayResult = MembershipResult | { readonly status: "confirm"; readonly lastDay: string; readonly message: string };

export const LAST_DAY_CONFIRMATION = "yes";
export const REMOVE_LAST_DAY = "remove";

export function membershipRefusalForMember(refusal: MembershipChangeRefusal | "missing-member", startsOn: string | undefined): string {
  switch (refusal) {
    case "missing-member":
      return "Your member record no longer exists. Ask the front desk.";
    case "has-membership":
      return "You already have a membership. Switch its plan or end it instead.";
    case "no-membership":
      return "You have no current membership.";
    case "same-plan":
      return "You're already on this plan.";
    case "before-today":
      return "Choose today or a later date.";
    case "before-start":
      return startsOn === undefined ? "The last day can't be before your membership starts." : `The last day can't be before your membership starts on ${startsOn}.`;
  }
}

export function unreadableDateMessage(raw: unknown, missing: string): string {
  return typeof raw === "string" && raw.trim() !== "" ? `${raw.trim()} isn't a real date. Choose another.` : missing;
}

function bookingsLabel(count: number): string {
  return count === 1 ? "1 booking" : `${String(count)} bookings`;
}

export function lastDayPreviewMessage(cancels: number, lastDay: string): string {
  return `This cancels ${bookingsLabel(cancels)} after ${lastDay}.`;
}

export function lastDaySavedMessage(cancelled: number, lastDay: string): string {
  return `Your last day is ${lastDay}. Cancelled ${bookingsLabel(cancelled)}.`;
}

export const LAST_DAY_REMOVED_MESSAGE = "Last day removed. Your membership has no end.";

function creditsLabel(count: number): string {
  return count === 1 ? "1 credit" : `${String(count)} credits`;
}

export function creditsLeftLabel(left: number, pack: Pick<ClassPack, "credits">): string {
  return `${String(left)} of ${creditsLabel(pack.credits)} left`;
}

export function packBoughtMessage(credits: number): string {
  return `You bought a pack of ${creditsLabel(credits)}.`;
}
