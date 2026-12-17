import "server-only";
import { createChangeQueue } from "@/lib/server/change-queue";
import { readCollection, writeCollection } from "@/lib/server/json-store";
import {
  Member,
  MemberId,
  type MembershipChange,
  type MembershipChangeRefusal,
  type MembershipPlan,
  type MembershipStart,
  type NewMember,
  setLastDay,
  sortByNewest,
  startMembership,
  StoredMember,
  switchPlan,
  utcDate,
} from "../model";

const COLLECTION = "members";

const oneChangeAtATime = createChangeQueue();

async function readMembers(): Promise<Member[]> {
  return readCollection(COLLECTION, StoredMember);
}

export async function listMembers(): Promise<Member[]> {
  return sortByNewest(await readMembers());
}

export async function getMember(id: string): Promise<Member | undefined> {
  return (await readMembers()).find((member) => member.id === id);
}

export function addMember(
  input: NewMember,
): Promise<{ readonly ok: true; readonly member: Member } | { readonly ok: false; readonly reason: "duplicate" }> {
  return oneChangeAtATime(async () => {
    const members = await readMembers();
    if (members.some((m) => m.email === input.email)) return { ok: false, reason: "duplicate" };
    const member = Member.parse({
      ...input,
      id: MemberId.parse(crypto.randomUUID()),
      joinedAt: new Date().toISOString(),
    });
    await writeCollection(COLLECTION, [...members, member]);
    return { ok: true, member };
  });
}

async function changeMemberNow(
  id: string,
  change: (member: Member) => MembershipChange,
): Promise<MembershipChange | { readonly ok: false; readonly reason: "missing-member" }> {
  const members = await readMembers();
  const member = members.find((candidate) => candidate.id === id);
  if (member === undefined) return { ok: false, reason: "missing-member" };
  const result = change(member);
  if (!result.ok) return result;
  await writeCollection(
    COLLECTION,
    members.map((candidate) => (candidate.id === id ? result.member : candidate)),
  );
  return result;
}

function changeMember(id: string, change: (member: Member) => MembershipChange) {
  return oneChangeAtATime(() => changeMemberNow(id, change));
}

export function startMemberMembership(id: string, start: MembershipStart, now: Date) {
  return changeMember(id, (member) => startMembership(member, start, utcDate(now)));
}

export function switchMemberPlan(id: string, plan: MembershipPlan, now: Date) {
  return changeMember(id, (member) => switchPlan(member, plan, utcDate(now)));
}

export type CancelBookingsAfterLastDay<T> = (member: Member, lastDay: string | null) => Promise<T>;

export async function changeLastDay<T>(
  id: string,
  lastDay: string | null,
  now: Date,
  cancelBookingsAfterLastDay: CancelBookingsAfterLastDay<T>,
): Promise<
  | { readonly ok: true; readonly member: Member; readonly cancelled: T }
  | { readonly ok: false; readonly reason: MembershipChangeRefusal | "missing-member" }
> {
  return oneChangeAtATime(async () => {
    const changed = await changeMemberNow(id, (member) => setLastDay(member, lastDay, utcDate(now)));
    if (!changed.ok) return changed;
    return { ok: true, member: changed.member, cancelled: await cancelBookingsAfterLastDay(changed.member, lastDay) };
  });
}
