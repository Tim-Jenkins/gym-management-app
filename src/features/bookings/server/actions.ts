"use server";

import { revalidatePath } from "next/cache";
import { formatDate, getMember, MemberId, membershipChangeRefusalMessage, parseMembershipDate } from "@/features/members";
import { type EditSessionResult, SessionId } from "@/features/sessions";
import {
  BookingId,
  type BookResult,
  type CancelBookingResult,
  type CancelSessionResult,
  cancellationRefusalMessage,
  type JoinWaitlistResult,
  type LastDayEntered,
  type LeaveWaitlistResult,
  bookingsCountLabel,
  type MembershipLastDayResult,
  leaveWaitlistRefusalMessage,
  refusalMessage,
  WaitlistEntryId,
  waitlistRefusalMessage,
} from "../model";
import {
  bookMember,
  cancelBooking,
  cancelSessionAndBookings,
  changeMembershipLastDay,
  editSessionWithBookings,
  joinWaitlist,
  leaveWaitlistEntry,
} from "./operations";
import { requireStaff } from "@/features/staff";

function refreshSession(sessionId: string): void {
  revalidatePath("/sessions");
  revalidatePath(`/sessions/${sessionId}`);
}

export async function submitBooking(_previous: BookResult, form: FormData): Promise<BookResult> {
  await requireStaff();
  const id = SessionId.safeParse(form.get("sessionId"));
  const memberId = form.get("memberId");
  const member = typeof memberId === "string" && memberId !== "" ? await getMember(memberId) : undefined;
  if (member === undefined) return { status: "invalid", message: "Choose a member to book" };
  if (!id.success) return { status: "refused", message: "This session no longer exists." };
  const result = await bookMember(id.data, member, new Date());
  if (!result.ok) {
    return { status: "refused", message: result.reason === "missing-session" ? "This session no longer exists." : refusalMessage(result.reason, member.name) };
  }
  refreshSession(id.data);
  revalidatePath(`/members/${member.id}`);
  return { status: "booked", memberName: member.name, usedCredit: result.booking.entitlement.kind === "credit" };
}

export async function submitBookingCancellation(_previous: CancelBookingResult, form: FormData): Promise<CancelBookingResult> {
  await requireStaff();
  const id = BookingId.safeParse(form.get("bookingId"));
  if (!id.success) return { status: "refused", message: "This booking no longer exists." };
  const result = await cancelBooking(id.data, new Date());
  if (!result.ok) {
    if (result.reason === "missing") return { status: "refused", message: "This booking no longer exists." };
    const member = await getMember(result.booking.memberId);
    return { status: "refused", message: cancellationRefusalMessage(result.reason, member?.name ?? "This member") };
  }
  refreshSession(result.booking.sessionId);
  for (const memberId of [result.booking.memberId, ...result.promotedMemberIds]) revalidatePath(`/members/${memberId}`);
  return { status: "done" };
}

const sessionCancellationRefusals: Record<"missing" | "already-cancelled" | "started", string> = {
  missing: "This session no longer exists.",
  "already-cancelled": "This session is already cancelled.",
  started: "This session has started, so it can't be cancelled.",
};

export async function submitSessionCancellation(_previous: CancelSessionResult, form: FormData): Promise<CancelSessionResult> {
  await requireStaff();
  const id = SessionId.safeParse(form.get("sessionId"));
  if (!id.success) return { status: "refused", message: "This session no longer exists." };
  const result = await cancelSessionAndBookings(id.data, new Date());
  if (!result.ok) {
    return { status: "refused", message: sessionCancellationRefusals[result.reason] };
  }
  refreshSession(id.data);
  for (const memberId of result.memberIds) revalidatePath(`/members/${memberId}`);
  return { status: "cancelled", bookingsCancelled: result.bookingsCancelled };
}

export async function submitSessionChanges(_previous: EditSessionResult, form: FormData): Promise<EditSessionResult> {
  await requireStaff();
  const id = SessionId.safeParse(form.get("sessionId"));
  if (!id.success) return { status: "missing" };
  const result = await editSessionWithBookings(
    id.data,
    { coach: form.get("coach"), startsAt: form.get("startsAt"), capacity: form.get("capacity") },
    new Date(),
  );
  if (result.status === "saved") {
    refreshSession(id.data);
    revalidatePath("/members/[id]", "page");
  }
  return result;
}

export async function submitWaitlistJoin(_previous: JoinWaitlistResult, form: FormData): Promise<JoinWaitlistResult> {
  await requireStaff();
  const id = SessionId.safeParse(form.get("sessionId"));
  const memberId = form.get("memberId");
  const member = typeof memberId === "string" && memberId !== "" ? await getMember(memberId) : undefined;
  if (member === undefined) return { status: "invalid", message: "Choose a member to add to the waitlist" };
  if (!id.success) return { status: "refused", message: "This session no longer exists." };
  const result = await joinWaitlist(id.data, member, new Date());
  if (!result.ok) {
    return { status: "refused", message: result.reason === "missing-session" ? "This session no longer exists." : waitlistRefusalMessage(result.reason, member.name) };
  }
  refreshSession(id.data);
  return { status: "joined", memberName: member.name, position: result.position };
}

export async function submitWaitlistLeave(_previous: LeaveWaitlistResult, form: FormData): Promise<LeaveWaitlistResult> {
  await requireStaff();
  const id = WaitlistEntryId.safeParse(form.get("entryId"));
  if (!id.success) return { status: "refused", message: "This waitlist entry no longer exists." };
  const result = await leaveWaitlistEntry(id.data, new Date());
  if (!result.ok) {
    if (result.reason === "missing") return { status: "refused", message: "This waitlist entry no longer exists." };
    const member = await getMember(result.entry.memberId);
    return { status: "refused", message: leaveWaitlistRefusalMessage(result.reason, member?.name ?? "This member") };
  }
  refreshSession(result.entry.sessionId);
  return { status: "left" };
}

const NOTHING_ENTERED: LastDayEntered = { lastDay: "", savedLastDay: "" };

function missingMember(entered: LastDayEntered): MembershipLastDayResult {
  return { status: "refused", message: "This member no longer exists.", entered };
}

function formText(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

async function saveLastDay(memberId: string, lastDay: string | null, entered: LastDayEntered): Promise<MembershipLastDayResult> {
  const result = await changeMembershipLastDay(memberId, lastDay, new Date());
  if (!result.ok) {
    const member = await getMember(memberId);
    if (result.reason === "missing-member" || member === undefined) return missingMember(entered);
    return { status: "refused", message: membershipChangeRefusalMessage(result.reason, member), entered };
  }
  revalidatePath("/members");
  for (const id of new Set([memberId, ...result.promotedMemberIds])) revalidatePath(`/members/${id}`);
  for (const sessionId of new Set(result.cancelled.map((booking) => booking.sessionId))) refreshSession(sessionId);
  if (lastDay === null) return { status: "done", lastDay, message: "Last day removed. The membership has no end." };
  return { status: "done", lastDay, message: `Last day set to ${formatDate(lastDay)}. Cancelled ${bookingsCountLabel(result.cancelled.length)}.` };
}

export async function submitMembershipLastDay(_previous: MembershipLastDayResult, form: FormData): Promise<MembershipLastDayResult> {
  await requireStaff();
  const entered: LastDayEntered = { lastDay: formText(form, "lastDay"), savedLastDay: formText(form, "savedLastDay") };
  const memberId = MemberId.safeParse(form.get("memberId"));
  if (!memberId.success) return missingMember(entered);
  const lastDay = parseMembershipDate(entered.lastDay);
  if (lastDay === undefined) return { status: "refused", message: "Enter the last day", entered };
  return saveLastDay(memberId.data, lastDay, entered);
}

export async function submitLastDayRemoval(_previous: MembershipLastDayResult, form: FormData): Promise<MembershipLastDayResult> {
  await requireStaff();
  const memberId = MemberId.safeParse(form.get("memberId"));
  if (!memberId.success) return missingMember(NOTHING_ENTERED);
  return saveLastDay(memberId.data, null, NOTHING_ENTERED);
}
