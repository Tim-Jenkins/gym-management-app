"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { signOutOfAccount } from "@/lib/server/auth";
import { signInWithinLimits } from "@/lib/server/sign-in-limit";
import { SIGN_IN_LIMITED_MESSAGE } from "@/lib/sign-in-limit";
import {
  type AddStaffResult,
  duplicateStaffEmailMessage,
  enteredText,
  formatExpiry,
  parseNewStaffAccount,
  REMOVE_MISSING_MESSAGE,
  REMOVE_SELF_MESSAGE,
  type RemoveStaffResult,
  SETUP_LINK_UNUSABLE_MESSAGE,
  SetupPassword,
  type SetupPasswordResult,
  setupLinkPath,
  SignInFields,
  STAFF_ACCOUNTS_PATH,
  STAFF_HOME_PATH,
  STAFF_SIGN_IN_PATH,
  STAFF_SIGN_IN_REFUSED_MESSAGE,
  type StaffSignInResult,
} from "../model";
import { createStaffAccount, removeStaffAccount, setPasswordWithSetupLink } from "./repository";
import { requireStaff } from "./signed-in-staff";

export async function signInAsStaff(_previous: StaffSignInResult, form: FormData): Promise<StaffSignInResult> {
  const fields = SignInFields.safeParse({ email: form.get("email"), password: form.get("password") });
  const outcome = fields.success ? await signInWithinLimits("staff", fields.data.email, fields.data.password, new Date()) : "refused";
  if (outcome !== "signed-in") {
    return { status: "refused", message: outcome === "limited" ? SIGN_IN_LIMITED_MESSAGE : STAFF_SIGN_IN_REFUSED_MESSAGE, enteredEmail: enteredText(form.get("email")) };
  }
  redirect(STAFF_HOME_PATH);
}

export async function signOutAsStaff(): Promise<void> {
  await signOutOfAccount("staff");
  redirect(STAFF_SIGN_IN_PATH);
}

export async function setUpStaffPassword(token: string, _previous: SetupPasswordResult, form: FormData): Promise<SetupPasswordResult> {
  const password = SetupPassword.safeParse(form.get("password"));
  if (!password.success) return { status: "invalid", message: password.error.issues[0]?.message ?? "Choose a password" };
  const result = await setPasswordWithSetupLink(token, password.data, new Date());
  if (!result.ok) return { status: "unusable", message: SETUP_LINK_UNUSABLE_MESSAGE };
  return { status: "done" };
}

async function appOrigin(): Promise<string> {
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host") ?? "localhost:3000";
  const protocol = requestHeaders.get("x-forwarded-proto") ?? "http";
  return `${protocol}://${host}`;
}

export async function submitNewStaffAccount(_previous: AddStaffResult, form: FormData): Promise<AddStaffResult> {
  await requireStaff();
  const entered = { name: enteredText(form.get("name")), email: enteredText(form.get("email")) };
  const parsed = parseNewStaffAccount({ name: form.get("name"), email: form.get("email") });
  if (!parsed.ok) return { status: "invalid", fieldErrors: parsed.fieldErrors, entered };
  const created = await createStaffAccount(parsed.value, new Date());
  if (!created.ok) return { status: "duplicate", message: duplicateStaffEmailMessage(parsed.value.email), entered };
  revalidatePath(STAFF_ACCOUNTS_PATH);
  return { status: "added", name: created.account.name, setupLink: `${await appOrigin()}${setupLinkPath(created.token)}`, expires: formatExpiry(created.expiresAt) };
}

export async function submitStaffRemoval(accountId: string): Promise<RemoveStaffResult> {
  const staff = await requireStaff();
  const result = await removeStaffAccount(accountId, staff.id);
  if (!result.ok) return { status: "refused", message: result.reason === "self" ? REMOVE_SELF_MESSAGE : REMOVE_MISSING_MESSAGE };
  revalidatePath(STAFF_ACCOUNTS_PATH);
  return { status: "removed" };
}
