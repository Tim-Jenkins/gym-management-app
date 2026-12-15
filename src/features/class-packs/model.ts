import { z } from "zod";

export const ClassPackId = z.uuid().brand<"ClassPackId">();
export type ClassPackId = z.infer<typeof ClassPackId>;

export const MAX_PACK_CREDITS = 50;
const CREDITS_ERROR = `Enter the number of credits as a whole number from 1 to ${String(MAX_PACK_CREDITS)}`;

const PackSize = z.preprocess(
  (value) => (typeof value === "string" && /^\d+$/.test(value.trim()) ? Number(value.trim()) : value),
  z.number({ error: CREDITS_ERROR }).int(CREDITS_ERROR).min(1, CREDITS_ERROR).max(MAX_PACK_CREDITS, CREDITS_ERROR),
);

export const NewClassPack = z.object({ credits: PackSize });
export type NewClassPack = z.infer<typeof NewClassPack>;

export const ClassPack = z
  .object({
    id: ClassPackId,
    memberId: z.uuid(),
    credits: z.number().int().min(1).max(MAX_PACK_CREDITS),
    creditsUsed: z.number().int().min(0),
    soldAt: z.iso.datetime(),
  })
  .refine((pack) => pack.creditsUsed <= pack.credits, "A pack cannot use more credits than it holds");
export type ClassPack = z.infer<typeof ClassPack>;

export type ClassPackFieldErrors = Partial<Record<keyof NewClassPack, string>>;

export type SellClassPackResult =
  | { readonly status: "idle" }
  | { readonly status: "sold"; readonly pack: ClassPack }
  | { readonly status: "invalid"; readonly fieldErrors: ClassPackFieldErrors }
  | { readonly status: "unknown-member" };

export function parseNewClassPack(
  input: unknown,
): { readonly ok: true; readonly value: NewClassPack } | { readonly ok: false; readonly fieldErrors: ClassPackFieldErrors } {
  const result = NewClassPack.safeParse(input);
  if (result.success) return { ok: true, value: result.data };
  return { ok: false, fieldErrors: { credits: CREDITS_ERROR } };
}

export function remainingCredits(pack: ClassPack): number {
  return pack.credits - pack.creditsUsed;
}

export function totalRemainingCredits(packs: readonly ClassPack[]): number {
  return packs.reduce((total, pack) => total + remainingCredits(pack), 0);
}

export function oldestFirst(packs: readonly ClassPack[]): ClassPack[] {
  return [...packs].sort((a, b) => a.soldAt.localeCompare(b.soldAt));
}

export function spendOldestCredit(
  packs: readonly ClassPack[],
  memberId: string,
):
  | { readonly ok: true; readonly packs: ClassPack[]; readonly packId: ClassPackId }
  | { readonly ok: false; readonly reason: "no-credits" } {
  const source = oldestFirst(packs).find((pack) => pack.memberId === memberId && remainingCredits(pack) > 0);
  if (source === undefined) return { ok: false, reason: "no-credits" };
  return {
    ok: true,
    packId: source.id,
    packs: packs.map((pack) => (pack.id === source.id ? { ...pack, creditsUsed: pack.creditsUsed + 1 } : pack)),
  };
}

export function refundCreditTo(
  packs: readonly ClassPack[],
  packId: ClassPackId,
): { readonly ok: true; readonly packs: ClassPack[] } | { readonly ok: false; readonly reason: "unknown-pack" | "nothing-to-refund" } {
  const target = packs.find((pack) => pack.id === packId);
  if (target === undefined) return { ok: false, reason: "unknown-pack" };
  if (target.creditsUsed === 0) return { ok: false, reason: "nothing-to-refund" };
  return {
    ok: true,
    packs: packs.map((pack) => (pack.id === packId ? { ...pack, creditsUsed: pack.creditsUsed - 1 } : pack)),
  };
}

export function creditsLabel(count: number): string {
  return count === 1 ? "1 credit" : `${String(count)} credits`;
}

export function formatSoldOn(soldAt: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(soldAt));
}
