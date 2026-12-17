import "server-only";
import { createChangeQueue } from "@/lib/server/change-queue";
import { readCollection, writeCollection } from "@/lib/server/json-store";
import {
  Member,
  MemberId,
  type MembershipChange,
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

function changeMember(
  id: string,
  change: (member: Member) => MembershipChange,
): Promise<MembershipChange | { readonly ok: false; readonly reason: "missing-member" }> {
  return oneChangeAtATime(async () => {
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
  });
}

export function startMemberMembership(id: string, start: MembershipStart, now: Date) {
  return changeMember(id, (member) => startMembership(member, start, utcDate(now)));
}

export function switchMemberPlan(id: string, plan: MembershipPlan, now: Date) {
  return changeMember(id, (member) => switchPlan(member, plan, utcDate(now)));
}

export function saveMembershipLastDay(id: string, lastDay: string | null, now: Date) {
  return changeMember(id, (member) => setLastDay(member, lastDay, utcDate(now)));
}
