import { z } from "zod";

export const MemberId = z.uuid().brand<"MemberId">();
export type MemberId = z.infer<typeof MemberId>;

export const MembershipPlan = z.enum(["monthly", "annual"]);
export type MembershipPlan = z.infer<typeof MembershipPlan>;

export const Membership = z.object({
  plan: MembershipPlan,
  startsOn: z.iso.date(),
  lastDay: z.iso.date().nullable().default(null),
});
export type Membership = z.infer<typeof Membership>;

const MembershipChoice = z.enum(["none", ...MembershipPlan.options], "Choose a membership");

const NewMemberFields = z.object({
  name: z.string().trim().min(1, "Enter the member's name").max(120, "Keep the name to 120 characters or fewer"),
  email: z.email("Enter a valid email address").trim().toLowerCase(),
  plan: MembershipChoice,
  startsOn: z.unknown().optional(),
});
type NewMemberField = keyof z.infer<typeof NewMemberFields>;
export type NewMemberFieldErrors = Partial<Record<NewMemberField, string>>;

const MembershipRequest = NewMemberFields.pick({ plan: true, startsOn: true });
const MembershipDate = z.iso.date();

export type NewMember = {
  readonly name: string;
  readonly email: string;
  readonly membership: MembershipStart | null;
};

export const Member = z.object({
  id: MemberId,
  name: z.string(),
  email: z.string(),
  joinedAt: z.iso.datetime(),
  membership: Membership.nullable(),
});
export type Member = z.infer<typeof Member>;

const MemberStoredBeforeStartDates = z
  .object({
    id: MemberId,
    name: z.string(),
    email: z.string(),
    joinedAt: z.iso.datetime(),
    plan: MembershipPlan,
  })
  .transform(({ plan, ...member }): Member => ({
    ...member,
    membership: { plan, startsOn: studioDate(new Date(member.joinedAt)), lastDay: null },
  }));

export const StoredMember = z.union([Member, MemberStoredBeforeStartDates]);

export type AddMemberResult =
  | { readonly status: "idle" }
  | { readonly status: "added"; readonly member: Member }
  | { readonly status: "invalid"; readonly fieldErrors: NewMemberFieldErrors }
  | { readonly status: "duplicate"; readonly email: string };

export function parseNewMember(
  input: unknown,
): { readonly ok: true; readonly value: NewMember } | { readonly ok: false; readonly fieldErrors: NewMemberFieldErrors } {
  const fieldErrors: NewMemberFieldErrors = {};
  const result = NewMemberFields.safeParse(input);
  if (!result.success) {
    for (const issue of result.error.issues) {
      const field = NewMemberFields.keyof().safeParse(issue.path[0]);
      if (field.success && fieldErrors[field.data] === undefined) {
        fieldErrors[field.data] = issue.message;
      }
    }
  }
  const choice = MembershipRequest.safeParse(input);
  const start = choice.success && choice.data.plan !== "none" ? MembershipDate.safeParse(choice.data.startsOn) : null;
  if (start !== null && !start.success) fieldErrors.startsOn = "Enter the membership start date";
  if (!result.success || (start !== null && !start.success)) return { ok: false, fieldErrors };
  const { name, email, plan } = result.data;
  if (plan === "none" || start === null) return { ok: true, value: { name, email, membership: null } };
  return { ok: true, value: { name, email, membership: { plan, startsOn: start.data } } };
}

function twoDigits(value: number): string {
  return String(value).padStart(2, "0");
}

export function studioDate(at: Date): string {
  return `${String(at.getFullYear())}-${twoDigits(at.getMonth() + 1)}-${twoDigits(at.getDate())}`;
}

export function coversDate(membership: Membership, date: string): boolean {
  return membership.startsOn <= date && (membership.lastDay === null || date <= membership.lastDay);
}

export function hasActiveMembership(member: Member, at: Date): boolean {
  return member.membership !== null && coversDate(member.membership, studioDate(at));
}

export function currentMembership(member: Member, today: string): Membership | null {
  const { membership } = member;
  if (membership === null) return null;
  return membership.lastDay !== null && membership.lastDay < today ? null : membership;
}

export function formatDate(isoDate: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${isoDate}T00:00:00.000Z`),
  );
}

export function formatStudioDate(at: Date): string {
  return formatDate(studioDate(at));
}

export function membershipStatus(member: Member, at: Date): string {
  const { membership } = member;
  if (membership === null) return "No membership";
  if (currentMembership(member, studioDate(at)) === null && membership.lastDay !== null) return `Ended ${formatDate(membership.lastDay)}`;
  if (!hasActiveMembership(member, at)) return `Starts ${formatDate(membership.startsOn)}`;
  return membership.lastDay === null ? "Active" : `Active until ${formatDate(membership.lastDay)}`;
}

export type MembershipChangeRefusal = "has-membership" | "no-membership" | "same-plan" | "before-today" | "before-start";

export type MembershipChange = { readonly ok: true; readonly member: Member } | { readonly ok: false; readonly reason: MembershipChangeRefusal };

export type MembershipStart = { readonly plan: MembershipPlan; readonly startsOn: string };

export function startMembership(member: Member, start: MembershipStart, today: string): MembershipChange {
  if (member.membership !== null && currentMembership(member, today) !== null) return { ok: false, reason: "has-membership" };
  if (start.startsOn < today) return { ok: false, reason: "before-today" };
  return { ok: true, member: { ...member, membership: { ...start, lastDay: null } } };
}

export function switchPlan(member: Member, plan: MembershipPlan, today: string): MembershipChange {
  const membership = currentMembership(member, today);
  if (membership === null) return { ok: false, reason: "no-membership" };
  if (membership.plan === plan) return { ok: false, reason: "same-plan" };
  return { ok: true, member: { ...member, membership: { ...membership, plan } } };
}

export function setLastDay(member: Member, lastDay: string | null, today: string): MembershipChange {
  const membership = currentMembership(member, today);
  if (membership === null) return { ok: false, reason: "no-membership" };
  if (lastDay !== null && lastDay < today) return { ok: false, reason: "before-today" };
  if (lastDay !== null && lastDay < membership.startsOn) return { ok: false, reason: "before-start" };
  return { ok: true, member: { ...member, membership: { ...membership, lastDay } } };
}

export function membershipChangeRefusalMessage(refusal: MembershipChangeRefusal, member: Member): string {
  switch (refusal) {
    case "has-membership":
      return `${member.name} already has a membership. Switch its plan or end it instead.`;
    case "no-membership":
      return `${member.name} has no current membership.`;
    case "same-plan":
      return `${member.name} is already on this plan.`;
    case "before-today":
      return "Choose today or a later date.";
    case "before-start":
      return member.membership === null
        ? "The last day can't be before the membership starts."
        : `The last day can't be before the membership starts on ${formatDate(member.membership.startsOn)}.`;
  }
}

export type MembershipStartFieldErrors = Partial<Record<keyof MembershipStart, string>>;

export function parseMembershipStart(
  input: unknown,
): { readonly ok: true; readonly value: MembershipStart } | { readonly ok: false; readonly fieldErrors: MembershipStartFieldErrors } {
  const fields = z.object({ plan: z.unknown(), startsOn: z.unknown() }).safeParse(input);
  const plan = MembershipPlan.safeParse(fields.success ? fields.data.plan : undefined);
  const startsOn = MembershipDate.safeParse(fields.success ? fields.data.startsOn : undefined);
  const fieldErrors: MembershipStartFieldErrors = {};
  if (!plan.success) fieldErrors.plan = "Choose monthly or annual";
  if (!startsOn.success) fieldErrors.startsOn = "Enter the membership start date";
  if (!plan.success || !startsOn.success) return { ok: false, fieldErrors };
  return { ok: true, value: { plan: plan.data, startsOn: startsOn.data } };
}

export function parseMembershipDate(input: unknown): string | undefined {
  const parsed = MembershipDate.safeParse(input);
  return parsed.success ? parsed.data : undefined;
}

export function parseMembershipPlan(input: unknown): MembershipPlan | undefined {
  const parsed = MembershipPlan.safeParse(input);
  return parsed.success ? parsed.data : undefined;
}

export type MembershipFormResult =
  | { readonly status: "idle" }
  | { readonly status: "done"; readonly message: string }
  | { readonly status: "invalid"; readonly fieldErrors: MembershipStartFieldErrors }
  | { readonly status: "refused"; readonly message: string };

export function sortByNewest(members: readonly Member[]): Member[] {
  return [...members].sort((a, b) => b.joinedAt.localeCompare(a.joinedAt));
}

export function memberCountLabel(count: number): string {
  return count === 1 ? "1 member" : `${String(count)} members`;
}
