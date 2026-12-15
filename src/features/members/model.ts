import { z } from "zod";

export const MemberId = z.uuid().brand<"MemberId">();
export type MemberId = z.infer<typeof MemberId>;

export const MembershipPlan = z.enum(["monthly", "annual"]);
export type MembershipPlan = z.infer<typeof MembershipPlan>;

export const NewMember = z.object({
  name: z.string().trim().min(1, "Enter the member's name").max(120, "Keep the name to 120 characters or fewer"),
  email: z.email("Enter a valid email address").trim().toLowerCase(),
  plan: MembershipPlan,
});
export type NewMember = z.infer<typeof NewMember>;

export const Member = NewMember.extend({
  id: MemberId,
  joinedAt: z.iso.datetime(),
});
export type Member = z.infer<typeof Member>;

export type AddMemberResult =
  | { readonly status: "idle" }
  | { readonly status: "added"; readonly member: Member }
  | {
      readonly status: "invalid";
      readonly fieldErrors: Partial<Record<keyof NewMember, string>>;
    }
  | { readonly status: "duplicate"; readonly email: string };

export function parseNewMember(input: unknown):
  | { readonly ok: true; readonly value: NewMember }
  | { readonly ok: false; readonly fieldErrors: Partial<Record<keyof NewMember, string>> } {
  const result = NewMember.safeParse(input);
  if (result.success) return { ok: true, value: result.data };
  const fieldErrors: Partial<Record<keyof NewMember, string>> = {};
  for (const issue of result.error.issues) {
    const field = NewMember.keyof().safeParse(issue.path[0]);
    if (field.success && fieldErrors[field.data] === undefined) {
      fieldErrors[field.data] = issue.message;
    }
  }
  return { ok: false, fieldErrors };
}

export function sortByNewest(members: readonly Member[]): Member[] {
  return [...members].sort((a, b) => b.joinedAt.localeCompare(a.joinedAt));
}

export function memberCountLabel(count: number): string {
  return count === 1 ? "1 member" : `${String(count)} members`;
}
