import "server-only";
import { collection, createStore, type Reader, type Writer } from "@/lib/server/json-store";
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
  studioDate,
} from "../model";

const MEMBERS = collection("members", StoredMember);

const store = createStore([MEMBERS]);

async function readMembers(from: Reader = store): Promise<Member[]> {
  return from.read(MEMBERS);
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
  return store.change(async (writer) => {
    const members = await readMembers(writer);
    if (members.some((m) => m.email === input.email)) return { ok: false, reason: "duplicate" };
    const member = Member.parse({
      ...input,
      id: MemberId.parse(crypto.randomUUID()),
      joinedAt: new Date().toISOString(),
    });
    await writer.write(MEMBERS, [...members, member]);
    return { ok: true, member };
  });
}

async function changeMemberNow(
  writer: Writer,
  id: string,
  change: (member: Member) => MembershipChange,
): Promise<MembershipChange | { readonly ok: false; readonly reason: "missing-member" }> {
  const members = await readMembers(writer);
  const member = members.find((candidate) => candidate.id === id);
  if (member === undefined) return { ok: false, reason: "missing-member" };
  const result = change(member);
  if (!result.ok) return result;
  await writer.write(
    MEMBERS,
    members.map((candidate) => (candidate.id === id ? result.member : candidate)),
  );
  return result;
}

function changeMember(id: string, change: (member: Member) => MembershipChange) {
  return store.change((writer) => changeMemberNow(writer, id, change));
}

export function startMemberMembership(id: string, start: MembershipStart, now: Date) {
  return changeMember(id, (member) => startMembership(member, start, studioDate(now)));
}

export function switchMemberPlan(id: string, plan: MembershipPlan, now: Date) {
  return changeMember(id, (member) => switchPlan(member, plan, studioDate(now)));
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
  return store.change(async (writer) => {
    const changed = await changeMemberNow(writer, id, (member) => setLastDay(member, lastDay, studioDate(now)));
    if (!changed.ok) return changed;
    return { ok: true, member: changed.member, cancelled: await cancelBookingsAfterLastDay(changed.member, lastDay) };
  });
}
