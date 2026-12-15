import { z } from "zod";

export const MemberId = z.uuid().brand<"MemberId">();
export type MemberId = z.infer<typeof MemberId>;

export const MembershipPlan = z.enum(["monthly", "annual"]);
export type MembershipPlan = z.infer<typeof MembershipPlan>;

export const Membership = z.object({
  plan: MembershipPlan,
  startsOn: z.iso.date(),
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
const MembershipStart = z.iso.date();

export type NewMember = {
  readonly name: string;
  readonly email: string;
  readonly membership: Membership | null;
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
    membership: { plan, startsOn: utcDate(new Date(member.joinedAt)) },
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
  const start = choice.success && choice.data.plan !== "none" ? MembershipStart.safeParse(choice.data.startsOn) : null;
  if (start !== null && !start.success) fieldErrors.startsOn = "Enter the membership start date";
  if (!result.success || (start !== null && !start.success)) return { ok: false, fieldErrors };
  const { name, email, plan } = result.data;
  if (plan === "none" || start === null) return { ok: true, value: { name, email, membership: null } };
  return { ok: true, value: { name, email, membership: { plan, startsOn: start.data } } };
}

export function utcDate(at: Date): string {
  return at.toISOString().slice(0, 10);
}

export function hasActiveMembership(member: Member, at: Date): boolean {
  return member.membership !== null && member.membership.startsOn <= utcDate(at);
}

export function formatDate(isoDate: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${isoDate}T00:00:00.000Z`),
  );
}

export function membershipStatus(member: Member, at: Date): string {
  if (member.membership === null) return "No membership";
  if (hasActiveMembership(member, at)) return "Active";
  return `Starts ${formatDate(member.membership.startsOn)}`;
}

export function sortByNewest(members: readonly Member[]): Member[] {
  return [...members].sort((a, b) => b.joinedAt.localeCompare(a.joinedAt));
}

export function memberCountLabel(count: number): string {
  return count === 1 ? "1 member" : `${String(count)} members`;
}
