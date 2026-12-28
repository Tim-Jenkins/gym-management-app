import "server-only";
import { redirect } from "next/navigation";
import { getMemberForAccount, type Member } from "@/features/members";
import { signedInAccount } from "@/lib/server/auth";
import { PORTAL_PATH } from "../model";

export async function currentMember(): Promise<Member | undefined> {
  const account = await signedInAccount("member");
  return account === undefined ? undefined : getMemberForAccount(account.id);
}

export async function requireMember(): Promise<Member> {
  const member = await currentMember();
  if (member === undefined) redirect(PORTAL_PATH);
  return member;
}
