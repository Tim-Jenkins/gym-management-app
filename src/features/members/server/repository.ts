import "server-only";
import { readCollection, writeCollection } from "@/lib/server/json-store";
import { Member, MemberId, type NewMember, sortByNewest, StoredMember } from "../model";

const COLLECTION = "members";

async function readMembers(): Promise<Member[]> {
  return readCollection(COLLECTION, StoredMember);
}

export async function listMembers(): Promise<Member[]> {
  return sortByNewest(await readMembers());
}

export async function getMember(id: string): Promise<Member | undefined> {
  return (await readMembers()).find((member) => member.id === id);
}

export async function addMember(
  input: NewMember,
): Promise<{ readonly ok: true; readonly member: Member } | { readonly ok: false; readonly reason: "duplicate" }> {
  const members = await readMembers();
  if (members.some((m) => m.email === input.email)) return { ok: false, reason: "duplicate" };
  const member = Member.parse({
    ...input,
    id: MemberId.parse(crypto.randomUUID()),
    joinedAt: new Date().toISOString(),
  });
  await writeCollection(COLLECTION, [...members, member]);
  return { ok: true, member };
}
