import "server-only";
import { members } from "@/lib/server/schema";
import { collection, createStore, type Writer } from "@/lib/server/store";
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
  switchPlan,
  studioDate,
} from "../model";

const MEMBERS = collection(members, Member, {
  toRow: (member: Member) => ({
    id: member.id,
    name: member.name,
    email: member.email,
    accountId: member.accountId,
    joinedAt: new Date(member.joinedAt),
    membershipPlan: member.membership?.plan ?? null,
    membershipStartsOn: member.membership?.startsOn ?? null,
    membershipLastDay: member.membership?.lastDay ?? null,
  }),
  fromRow: (row) => ({
    id: row.id,
    name: row.name,
    email: row.email,
    accountId: row.accountId,
    joinedAt: row.joinedAt.toISOString(),
    membership: row.membershipPlan === null ? null : { plan: row.membershipPlan, startsOn: row.membershipStartsOn, lastDay: row.membershipLastDay },
  }),
});

const store = createStore([MEMBERS]);

function readMembers(writer: Writer): Promise<Member[]> {
  return writer.read(MEMBERS);
}

export async function listMembers(): Promise<Member[]> {
  return sortByNewest(await store.read(MEMBERS));
}

export async function getMember(id: string): Promise<Member | undefined> {
  return (await store.read(MEMBERS)).find((member) => member.id === id);
}

export async function getMemberForAccount(accountId: string): Promise<Member | undefined> {
  return (await store.read(MEMBERS)).find((member) => member.accountId === accountId);
}

function newMember(input: NewMember, accountId: string | null): Member {
  return Member.parse({
    ...input,
    id: MemberId.parse(crypto.randomUUID()),
    accountId,
    joinedAt: new Date().toISOString(),
  });
}

export type CreateAccount<T extends { readonly accountId: string }> = () => Promise<
  ({ readonly ok: true } & T) | { readonly ok: false; readonly reason: "duplicate" }
>;

export function signUpMember<T extends { readonly accountId: string }>(
  input: { readonly name: string; readonly email: string },
  createAccount: CreateAccount<T>,
): Promise<{ readonly ok: true; readonly member: Member; readonly account: T } | { readonly ok: false; readonly reason: "duplicate" }> {
  return store.change(async (writer) => {
    const members = await readMembers(writer);
    if (members.some((m) => m.email === input.email)) return { ok: false, reason: "duplicate" };
    const account = await createAccount();
    if (!account.ok) return account;
    const member = newMember({ ...input, membership: null }, account.accountId);
    await writer.write(MEMBERS, [...members, member]);
    return { ok: true, member, account };
  });
}

export function storeSeedMemberships(seeds: readonly { readonly memberId: string; readonly membership: MembershipStart }[]): Promise<Member[]> {
  return store.change(async (writer) => {
    const members = (await readMembers(writer)).map((member) => {
      const seed = seeds.find(({ memberId }) => memberId === member.id);
      return seed === undefined ? member : Member.parse({ ...member, membership: { ...seed.membership, lastDay: null } });
    });
    await writer.write(MEMBERS, members);
    return members;
  });
}

export function addMember(
  input: NewMember,
): Promise<{ readonly ok: true; readonly member: Member } | { readonly ok: false; readonly reason: "duplicate" }> {
  return store.change(async (writer) => {
    const members = await readMembers(writer);
    if (members.some((m) => m.email === input.email)) return { ok: false, reason: "duplicate" };
    const member = newMember(input, null);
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
