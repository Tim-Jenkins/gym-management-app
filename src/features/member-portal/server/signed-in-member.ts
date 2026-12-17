import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getMember, type Member } from "@/features/members";
import { PORTAL_PATH, SIGNED_IN_MEMBER_COOKIE, signedInMemberId } from "../model";

export async function currentMember(): Promise<Member | undefined> {
  const id = signedInMemberId((await cookies()).get(SIGNED_IN_MEMBER_COOKIE)?.value);
  return id === undefined ? undefined : getMember(id);
}

export async function requireMember(): Promise<Member> {
  const member = await currentMember();
  if (member === undefined) redirect(PORTAL_PATH);
  return member;
}
