"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getMember, MemberId } from "@/features/members";
import { PORTAL_HOME_PATH, PORTAL_PATH, SIGNED_IN_MEMBER_COOKIE } from "../model";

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
