import { MemberId } from "@/features/members";

export const SIGNED_IN_MEMBER_COOKIE = "portal-member";

export const PORTAL_PATH = "/portal";
export const PORTAL_HOME_PATH = "/portal/home";

export function signedInMemberId(cookieValue: string | undefined): MemberId | undefined {
  const parsed = MemberId.safeParse(cookieValue);
  return parsed.success ? parsed.data : undefined;
}
