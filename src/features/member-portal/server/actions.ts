"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  BookingId,
  bookMember,
  cancelOwnBooking,
  changeMembershipLastDay,
  joinWaitlist,
  leaveOwnWaitlistEntry,
  previewMembershipLastDay,
  WaitlistEntryId,
} from "@/features/bookings";
import { parseNewClassPack, sellClassPack } from "@/features/class-packs";
import {
  formatDate,
  getMember,
  type Member,
  type MembershipChangeRefusal,
  parseMembershipDate,
  parseMembershipPlan,
  parseMembershipStart,
  signUpMember,
  startMemberMembership,
  switchMemberPlan,
} from "@/features/members";
import { SessionId } from "@/features/sessions";
import {
  type BookingCancellationOutcome,
  bookingCancellationResult,
  LAST_DAY_CONFIRMATION,
  LAST_DAY_REMOVED_MESSAGE,
  LATE_CONFIRMATION,
  type LastDayResult,
  lastDayPreviewMessage,
  lastDaySavedMessage,
  MISSING_SESSION_MESSAGE,
  type MembershipResult,
  membershipRefusalForMember,
  type MyBookingResult,
  PORTAL_BOOKINGS_PATH,
  PORTAL_HOME_PATH,
  PORTAL_MEMBERSHIP_PATH,
  PORTAL_PATH,
  PORTAL_SCHEDULE_PATH,
  duplicateEmailMessage,
  enteredText,
  parseSignUp,
  SIGN_IN_REFUSED_MESSAGE,
  SignInFields,
  type SignInResult,
  type SignUpResult,
  ScheduleChoice,
  type ScheduleChoiceOutcome,
  type ScheduleChoiceResult,
  leavesSchedule,
  packBoughtMessage,
  planName,
  REMOVE_LAST_DAY,
  scheduleChoiceResult,
  unreadableDateMessage,
  type WaitlistLeaveOutcome,
  waitlistLeaveResult,
} from "../model";
import { createAccount, keepAccountCookies, signOutOfAccount } from "@/lib/server/auth";
import { signInWithinLimits } from "@/lib/server/sign-in-limit";
import { SIGN_IN_LIMITED_MESSAGE } from "@/lib/sign-in-limit";
import { requireMember } from "./signed-in-member";

export async function signUp(_previous: SignUpResult, form: FormData): Promise<SignUpResult> {
  const entered = { name: enteredText(form.get("name")), email: enteredText(form.get("email")) };
  const parsed = parseSignUp({ name: form.get("name"), email: form.get("email"), password: form.get("password") });
  if (!parsed.ok) return { status: "invalid", fieldErrors: parsed.fieldErrors, entered };
  const { name, email } = parsed.value;
  const result = await signUpMember({ name, email }, () => createAccount(parsed.value));
  if (!result.ok) return { status: "duplicate", message: duplicateEmailMessage(email), entered };
  await keepAccountCookies(result.account.cookies);
  revalidatePath("/members");
  redirect(PORTAL_HOME_PATH);
}

export async function signIn(_previous: SignInResult, form: FormData): Promise<SignInResult> {
  const fields = SignInFields.safeParse({ email: form.get("email"), password: form.get("password") });
  const outcome = fields.success ? await signInWithinLimits("member", fields.data.email, fields.data.password, new Date()) : "refused";
  if (outcome !== "signed-in") {
    return { status: "refused", message: outcome === "limited" ? SIGN_IN_LIMITED_MESSAGE : SIGN_IN_REFUSED_MESSAGE, enteredEmail: enteredText(form.get("email")) };
  }
  redirect(PORTAL_HOME_PATH);
}

export async function signOut(): Promise<void> {
  await signOutOfAccount("member");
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

export async function submitScheduleChoice(_previous: ScheduleChoiceResult, form: FormData): Promise<ScheduleChoiceResult> {
  const member = await requireMember();
  const id = SessionId.safeParse(form.get("sessionId"));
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

function refreshMembership(memberIds: readonly string[], sessionIds: readonly string[]): void {
  for (const path of [PORTAL_MEMBERSHIP_PATH, PORTAL_BOOKINGS_PATH, PORTAL_SCHEDULE_PATH, "/members"]) revalidatePath(path);
  for (const id of new Set(memberIds)) revalidatePath(`/members/${id}`);
  for (const id of new Set(sessionIds)) revalidatePath(`/sessions/${id}`);
  if (sessionIds.length > 0) revalidatePath("/sessions");
}

async function refused(memberId: string, reason: MembershipChangeRefusal | "missing-member"): Promise<{ readonly status: "refused"; readonly message: string }> {
  const startsOn = (await getMember(memberId))?.membership?.startsOn;
  return { status: "refused", message: membershipRefusalForMember(reason, startsOn === undefined ? undefined : formatDate(startsOn)) };
}

export async function submitOwnMembershipStart(_previous: MembershipResult, form: FormData): Promise<MembershipResult> {
  const member = await requireMember();
  const startsOn = form.get("startsOn");
  const parsed = parseMembershipStart({ plan: form.get("plan"), startsOn });
  if (!parsed.ok) return { status: "refused", message: parsed.fieldErrors.plan ?? unreadableDateMessage(startsOn, "Choose a start date.") };
  const result = await startMemberMembership(member.id, parsed.value, new Date());
  if (!result.ok) return refused(member.id, result.reason);
  refreshMembership([member.id], []);
  return { status: "done", message: `Your ${planName[parsed.value.plan]} membership starts on ${formatDate(parsed.value.startsOn)}.` };
}

export async function submitOwnPlanSwitch(_previous: MembershipResult, form: FormData): Promise<MembershipResult> {
  const member = await requireMember();
  const chosen = parseMembershipPlan(form.get("plan"));
  if (chosen === undefined) return { status: "refused", message: "Choose monthly or annual." };
  const result = await switchMemberPlan(member.id, chosen, new Date());
  if (!result.ok) return refused(member.id, result.reason);
  refreshMembership([member.id], []);
  return { status: "done", message: `Switched to the ${planName[chosen]} plan.` };
}

async function saveOwnLastDay(member: Member, lastDay: string | null): Promise<LastDayResult> {
  const result = await changeMembershipLastDay(member.id, lastDay, new Date());
  if (!result.ok) return refused(member.id, result.reason);
  refreshMembership(
    [member.id, ...result.promotedMemberIds],
    result.cancelled.map((booking) => booking.sessionId),
  );
  return { status: "done", message: lastDay === null ? LAST_DAY_REMOVED_MESSAGE : lastDaySavedMessage(result.cancelled.length, formatDate(lastDay)) };
}

export async function submitOwnLastDay(_previous: LastDayResult, form: FormData): Promise<LastDayResult> {
  const member = await requireMember();
  if (form.get("intent") === REMOVE_LAST_DAY) return saveOwnLastDay(member, null);
  const raw = form.get("lastDay");
  const lastDay = parseMembershipDate(raw);
  if (lastDay === undefined) return { status: "refused", message: unreadableDateMessage(raw, "Choose a last day.") };
  if (form.get("confirm") === LAST_DAY_CONFIRMATION) return saveOwnLastDay(member, lastDay);
  const preview = await previewMembershipLastDay(member.id, lastDay, new Date());
  if (!preview.ok) return refused(member.id, preview.reason);
  return { status: "confirm", lastDay, message: lastDayPreviewMessage(preview.cancels, formatDate(lastDay)) };
}

export async function submitOwnClassPackPurchase(_previous: MembershipResult, form: FormData): Promise<MembershipResult> {
  const member = await requireMember();
  const parsed = parseNewClassPack({ credits: form.get("credits") });
  if (!parsed.ok) return { status: "refused", message: parsed.fieldErrors.credits ?? "Enter the number of credits." };
  const pack = await sellClassPack(member.id, parsed.value);
  refreshMembership([member.id], []);
  return { status: "done", message: packBoughtMessage(pack.credits) };
}
