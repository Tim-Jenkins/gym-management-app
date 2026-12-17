"use server";

import { revalidatePath } from "next/cache";
import { getMember } from "@/features/members";
import { type EditSessionResult, SessionId } from "@/features/sessions";
import {
  BookingId,
  type BookResult,
  type CancelBookingResult,
  type CancelSessionResult,
  type JoinWaitlistResult,
  type LeaveWaitlistResult,
  leaveWaitlistRefusalMessage,
  refusalMessage,
  WaitlistEntryId,
  waitlistRefusalMessage,
} from "../model";
import { bookMember, cancelBooking, cancelSessionAndBookings, editSessionWithBookings, joinWaitlist, leaveWaitlistEntry } from "./operations";

function refreshSession(sessionId: string): void {
  revalidatePath("/sessions");
  revalidatePath(`/sessions/${sessionId}`);
}

export async function submitBooking(sessionId: string, _previous: BookResult, form: FormData): Promise<BookResult> {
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
  const id = BookingId.safeParse(bookingId);
  if (!id.success) return { status: "refused", message: "This booking no longer exists." };
  const result = await cancelBooking(id.data, new Date());
  if (!result.ok) {
    return { status: "refused", message: result.reason === "missing" ? "This booking no longer exists." : "This booking is already cancelled." };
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
