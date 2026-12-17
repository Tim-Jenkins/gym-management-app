"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { BookingId, bookMember, cancelOwnBooking, joinWaitlist, leaveOwnWaitlistEntry, WaitlistEntryId } from "@/features/bookings";
import { getMember, type Member, MemberId } from "@/features/members";
import { SessionId } from "@/features/sessions";
import {
  type BookingCancellationOutcome,
  bookingCancellationResult,
  LATE_CONFIRMATION,
  MISSING_SESSION_MESSAGE,
  type MyBookingResult,
  PORTAL_BOOKINGS_PATH,
  PORTAL_HOME_PATH,
  PORTAL_PATH,
  PORTAL_SCHEDULE_PATH,
  SIGNED_IN_MEMBER_COOKIE,
  ScheduleChoice,
  type ScheduleChoiceOutcome,
  type ScheduleChoiceResult,
  leavesSchedule,
  scheduleChoiceResult,
  type WaitlistLeaveOutcome,
  waitlistLeaveResult,
} from "../model";
import { requireMember } from "./signed-in-member";

export async function signIn(form: FormData): Promise<void> {
  const id = MemberId.safeParse(form.get("memberId"));
  const member = id.success ? await getMember(id.data) : undefined;
  if (member === undefined) redirect(PORTAL_PATH);
  (await cookies()).set(SIGNED_IN_MEMBER_COOKIE, member.id, { path: PORTAL_PATH, httpOnly: true, sameSite: "lax" });
  redirect(PORTAL_HOME_PATH);
}

export async function signOut(): Promise<void> {
  (await cookies()).delete({ name: SIGNED_IN_MEMBER_COOKIE, path: PORTAL_PATH });
  redirect(PORTAL_PATH);
}

async function makeChoice(choice: ScheduleChoice, sessionId: SessionId, member: Member, now: Date): Promise<ScheduleChoiceOutcome> {
  if (choice === "book") {
    const booked = await bookMember(sessionId, member, now);
    if (booked.ok) return { status: "booked", usedCredit: booked.booking.entitlement.kind === "credit" };
    return { status: "refused", reason: booked.reason };
  }
  const joined = await joinWaitlist(sessionId, member, now);
  if (joined.ok) return { status: "joined", position: joined.position };
  return { status: "refused", reason: joined.reason };
}

export async function submitScheduleChoice(sessionId: string, _previous: ScheduleChoiceResult, form: FormData): Promise<ScheduleChoiceResult> {
  const member = await requireMember();
  const id = SessionId.safeParse(sessionId);
  const choice = ScheduleChoice.safeParse(form.get("choice"));
  if (!id.success) return { status: "refused", message: MISSING_SESSION_MESSAGE };
  if (!choice.success) return { status: "refused", message: "Choose to book or to join the waitlist." };
  const outcome = await makeChoice(choice.data, id.data, member, new Date());
  if (!leavesSchedule(outcome)) revalidatePath(PORTAL_SCHEDULE_PATH);
  return scheduleChoiceResult(outcome);
}

function refreshMyBookings(): void {
  revalidatePath(PORTAL_BOOKINGS_PATH);
  revalidatePath(PORTAL_SCHEDULE_PATH);
}

async function cancelForMember(bookingId: unknown, member: Member, lateConfirmed: boolean): Promise<BookingCancellationOutcome> {
  const id = BookingId.safeParse(bookingId);
  if (!id.success) return { status: "refused", reason: "missing" };
  const result = await cancelOwnBooking(id.data, member.id, new Date(), { lateConfirmed });
  if (result.ok) return { status: "cancelled" };
  if (result.reason === "needs-late-confirmation") return { status: "needs-late-confirmation", usedCredit: result.booking.entitlement.kind === "credit" };
  return { status: "refused", reason: result.reason };
}

export async function submitOwnBookingCancellation(_previous: MyBookingResult, form: FormData): Promise<MyBookingResult> {
  const member = await requireMember();
  const outcome = await cancelForMember(form.get("bookingId"), member, form.get("confirm") === LATE_CONFIRMATION);
  if (outcome.status === "cancelled") refreshMyBookings();
  return bookingCancellationResult(outcome);
}

async function leaveForMember(entryId: unknown, member: Member): Promise<WaitlistLeaveOutcome> {
  const id = WaitlistEntryId.safeParse(entryId);
  if (!id.success) return { status: "refused", reason: "missing" };
  const result = await leaveOwnWaitlistEntry(id.data, member.id, new Date());
  return result.ok ? { status: "left" } : { status: "refused", reason: result.reason };
}

export async function submitOwnWaitlistLeave(_previous: MyBookingResult, form: FormData): Promise<MyBookingResult> {
  const member = await requireMember();
  const outcome = await leaveForMember(form.get("entryId"), member);
  if (outcome.status === "left") refreshMyBookings();
  return waitlistLeaveResult(outcome);
}
