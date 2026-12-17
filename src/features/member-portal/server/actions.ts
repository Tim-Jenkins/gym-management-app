"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { bookMember, joinWaitlist } from "@/features/bookings";
import { getMember, type Member, MemberId } from "@/features/members";
import { SessionId } from "@/features/sessions";
import {
  MISSING_SESSION_MESSAGE,
  PORTAL_HOME_PATH,
  PORTAL_PATH,
  PORTAL_SCHEDULE_PATH,
  SIGNED_IN_MEMBER_COOKIE,
  ScheduleChoice,
  type ScheduleChoiceOutcome,
  type ScheduleChoiceResult,
  leavesSchedule,
  scheduleChoiceResult,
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
