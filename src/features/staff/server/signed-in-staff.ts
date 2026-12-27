import "server-only";
import { redirect } from "next/navigation";
import { signedInAccount } from "@/lib/server/auth";
import { STAFF_SIGN_IN_PATH, type StaffAccount } from "../model";

export function currentStaff(): Promise<StaffAccount | undefined> {
  return signedInAccount("staff");
}

export async function requireStaff(): Promise<StaffAccount> {
  const staff = await currentStaff();
  if (staff === undefined) redirect(STAFF_SIGN_IN_PATH);
  return staff;
}
