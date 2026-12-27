"use server";

import { revalidatePath } from "next/cache";
import {
  type MembershipChangeRefusal,
  type MembershipFormResult,
  membershipChangeRefusalMessage,
  parseMembershipPlan,
  parseMembershipStart,
} from "../model";
import { getMember, startMemberMembership, switchMemberPlan } from "./repository";
import { planLabel } from "../ui/planLabel";
import { requireStaff } from "@/features/staff";

async function refusal(memberId: string, reason: MembershipChangeRefusal | "missing-member"): Promise<MembershipFormResult> {
  const member = await getMember(memberId);
  if (member === undefined || reason === "missing-member") return { status: "refused", message: "This member no longer exists." };
  return { status: "refused", message: membershipChangeRefusalMessage(reason, member) };
}

export async function submitMembershipStart(memberId: string, _previous: MembershipFormResult, form: FormData): Promise<MembershipFormResult> {
  await requireStaff();
  const parsed = parseMembershipStart({ plan: form.get("plan"), startsOn: form.get("startsOn") });
  if (!parsed.ok) return { status: "invalid", fieldErrors: parsed.fieldErrors };
  const result = await startMemberMembership(memberId, parsed.value, new Date());
  if (!result.ok) return refusal(memberId, result.reason);
  revalidatePath("/members");
  revalidatePath(`/members/${memberId}`);
  return { status: "done", message: `Started a ${planLabel[parsed.value.plan]} membership.` };
}

export async function submitPlanSwitch(memberId: string, plan: string): Promise<MembershipFormResult> {
  await requireStaff();
  const chosen = parseMembershipPlan(plan);
  if (chosen === undefined) return { status: "refused", message: "Choose monthly or annual." };
  const result = await switchMemberPlan(memberId, chosen, new Date());
  if (!result.ok) return refusal(memberId, result.reason);
  revalidatePath("/members");
  revalidatePath(`/members/${memberId}`);
  return { status: "done", message: `Switched to the ${planLabel[chosen]} plan.` };
}
