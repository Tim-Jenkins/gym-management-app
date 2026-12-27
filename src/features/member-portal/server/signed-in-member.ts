import "server-only";
import { redirect } from "next/navigation";
import { getMemberForAccount, type Member } from "@/features/members";
import { signedInAccountId } from "@/lib/server/auth";
import { PORTAL_PATH } from "../model";

export async function currentMember(): Promise<Member | undefined> {
  const accountId = await signedInAccountId();
  return accountId === undefined ? undefined : getMemberForAccount(accountId);
}

export async function requireMember(): Promise<Member> {
  const member = await currentMember();
  if (member === undefined) redirect(PORTAL_PATH);
  return member;
}
