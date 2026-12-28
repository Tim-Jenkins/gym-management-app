"use server";

import { revalidatePath } from "next/cache";
import { formatDate, getMember, membershipChangeRefusalMessage, parseMembershipDate } from "@/features/members";
import { type EditSessionResult, SessionId } from "@/features/sessions";
import {
  BookingId,
  type BookResult,
  type CancelBookingResult,
  type CancelSessionResult,
  cancellationRefusalMessage,
  type JoinWaitlistResult,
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

export async function submitBooking(sessionId: string, _previous: BookResult, form: FormData): Promise<BookResult> {
  await requireStaff();
  const id = SessionId.safeParse(sessionId);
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

export async function submitBookingCancellation(bookingId: string): Promise<CancelBookingResult> {
  await requireStaff();
  const id = BookingId.safeParse(bookingId);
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

export async function submitSessionCancellation(sessionId: string): Promise<CancelSessionResult> {
  await requireStaff();
  const id = SessionId.safeParse(sessionId);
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

export async function submitWaitlistJoin(sessionId: string, _previous: JoinWaitlistResult, form: FormData): Promise<JoinWaitlistResult> {
  await requireStaff();
  const id = SessionId.safeParse(sessionId);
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

export async function submitWaitlistLeave(entryId: string): Promise<LeaveWaitlistResult> {
  await requireStaff();
  const id = WaitlistEntryId.safeParse(entryId);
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

async function saveLastDay(memberId: string, lastDay: string | null): Promise<MembershipLastDayResult> {
  const result = await changeMembershipLastDay(memberId, lastDay, new Date());
  if (!result.ok) {
    const member = await getMember(memberId);
    const message = result.reason === "missing-member" || member === undefined ? "This member no longer exists." : membershipChangeRefusalMessage(result.reason, member);
    return { status: "refused", message };
  }
  revalidatePath("/members");
  for (const id of new Set([memberId, ...result.promotedMemberIds])) revalidatePath(`/members/${id}`);
  for (const sessionId of new Set(result.cancelled.map((booking) => booking.sessionId))) refreshSession(sessionId);
  if (lastDay === null) return { status: "done", lastDay, message: "Last day removed. The membership has no end." };
  return { status: "done", lastDay, message: `Last day set to ${formatDate(lastDay)}. Cancelled ${bookingsCountLabel(result.cancelled.length)}.` };
}

export async function submitMembershipLastDay(memberId: string, _previous: MembershipLastDayResult, form: FormData): Promise<MembershipLastDayResult> {
  await requireStaff();
  const lastDay = parseMembershipDate(form.get("lastDay"));
  if (lastDay === undefined) return { status: "refused", message: "Enter the last day" };
  return saveLastDay(memberId, lastDay);
}

export async function submitLastDayRemoval(memberId: string): Promise<MembershipLastDayResult> {
  await requireStaff();
  return saveLastDay(memberId, null);
}
