import { z } from "zod";
import { AccountPassword } from "@/lib/account-password";
import { formatInStudio } from "@/lib/studio-time";

export const STAFF_HOME_PATH = "/";
export const STAFF_SIGN_IN_PATH = "/sign-in";
export const STAFF_ACCOUNTS_PATH = "/staff";
export const SETUP_LINK_PATH = "/setup";

export const SETUP_LINK_LIFETIME_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

export function setupLinkPath(token: string): string {
  return `${SETUP_LINK_PATH}/${token}`;
}

export function setupLinkExpiresAt(createdAt: Date): Date {
  return new Date(createdAt.getTime() + SETUP_LINK_LIFETIME_DAYS * DAY_MS);
}

export const SetupLink = z.object({
  id: z.uuid(),
  accountId: z.string().min(1),
  tokenHash: z.string().regex(/^[0-9a-f]{64}$/),
  expiresAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
});
export type SetupLink = z.infer<typeof SetupLink>;

export function isSetupLinkUsable(link: SetupLink, now: Date): boolean {
  return now.getTime() < Date.parse(link.expiresAt);
}

export type StaffAccount = { readonly id: string; readonly name: string; readonly email: string };

export type StaffSetup = { readonly status: "password-set" } | { readonly status: "link-waiting"; readonly expiresAt: string } | { readonly status: "link-expired" };

export function staffSetup(links: readonly SetupLink[], now: Date): StaffSetup {
  if (links.length === 0) return { status: "password-set" };
  const usable = links.filter((link) => isSetupLinkUsable(link, now)).sort((a, b) => Date.parse(b.expiresAt) - Date.parse(a.expiresAt));
  const latest = usable[0];
  return latest === undefined ? { status: "link-expired" } : { status: "link-waiting", expiresAt: latest.expiresAt };
}

export function formatExpiry(expiresAt: string): string {
  return formatInStudio(new Date(expiresAt), { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
}

export function setupLabel(setup: StaffSetup): string {
  if (setup.status === "password-set") return "Password set";
  if (setup.status === "link-expired") return "Setup link expired";
  return `Setup link waiting, expires ${formatExpiry(setup.expiresAt)}`;
}

const NewStaffAccountFields = z.object({
  name: z
    .string("Enter their name")
    .trim()
    .min(1, "Enter their name")
    .max(120, "Keep the name to 120 characters or fewer")
    .refine((name) => !name.includes("\u0000"), "Remove the hidden character from the name"),
  email: z.email("Enter a valid email address").trim().toLowerCase(),
});
export type NewStaffAccount = z.infer<typeof NewStaffAccountFields>;
export type NewStaffAccountFieldErrors = Partial<Record<keyof NewStaffAccount, string>>;

export function parseNewStaffAccount(
  input: unknown,
): { readonly ok: true; readonly value: NewStaffAccount } | { readonly ok: false; readonly fieldErrors: NewStaffAccountFieldErrors } {
  const result = NewStaffAccountFields.safeParse(input);
  if (result.success) return { ok: true, value: result.data };
  const fieldErrors: NewStaffAccountFieldErrors = {};
  for (const issue of result.error.issues) {
    const field = NewStaffAccountFields.keyof().safeParse(issue.path[0]);
    if (field.success) fieldErrors[field.data] ??= issue.message;
  }
  return { ok: false, fieldErrors };
}

export function enteredText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function duplicateStaffEmailMessage(email: string): string {
  return `${email} already has an account. Use a different email for the staff account.`;
}

export type AddStaffResult =
  | { readonly status: "idle" }
  | { readonly status: "invalid"; readonly fieldErrors: NewStaffAccountFieldErrors; readonly entered: { readonly name: string; readonly email: string } }
  | { readonly status: "duplicate"; readonly message: string; readonly entered: { readonly name: string; readonly email: string } }
  | { readonly status: "added"; readonly name: string; readonly setupLink: string; readonly expires: string };

export type RemoveStaffResult = { readonly status: "idle" } | { readonly status: "removed" } | { readonly status: "refused"; readonly message: string };

export const REMOVE_SELF_MESSAGE = "You can't remove your own staff account. Ask a colleague to remove it.";
export const REMOVE_MISSING_MESSAGE = "That staff account no longer exists.";

export const SignInFields = z.object({ email: z.email().trim().toLowerCase(), password: z.string().min(1) });

export const STAFF_SIGN_IN_REFUSED_MESSAGE = "That email and password don't match a staff account.";

export type StaffSignInResult = { readonly status: "idle" } | { readonly status: "refused"; readonly message: string; readonly enteredEmail: string };

export const SetupPassword = AccountPassword;

export const SETUP_LINK_UNUSABLE_MESSAGE = "This setup link has expired or has already been used. Ask a colleague in the staff portal for a new staff account.";

export type SetupPasswordResult =
  | { readonly status: "idle" }
  | { readonly status: "invalid"; readonly message: string }
  | { readonly status: "unusable"; readonly message: string }
  | { readonly status: "done" };
