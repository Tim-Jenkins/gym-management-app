import "server-only";
import { classPacks } from "@/lib/server/schema";
import { collection, createStore, type Writer } from "@/lib/server/store";
import { ClassPack, ClassPackId, type NewClassPack, oldestFirst, refundCreditTo, spendOldestCredit, totalRemainingCredits } from "../model";

const CLASS_PACKS = collection(classPacks, ClassPack, {
  toRow: (pack: ClassPack) => ({ ...pack, soldAt: new Date(pack.soldAt) }),
  fromRow: (row) => ({ ...row, soldAt: row.soldAt.toISOString() }),
});

const store = createStore([CLASS_PACKS]);

function readPacks(writer: Writer): Promise<ClassPack[]> {
  return writer.read(CLASS_PACKS);
}

export async function listClassPacks(memberId: string): Promise<ClassPack[]> {
  return oldestFirst((await store.read(CLASS_PACKS)).filter((pack) => pack.memberId === memberId));
}

export async function creditBalance(memberId: string): Promise<number> {
  return totalRemainingCredits(await listClassPacks(memberId));
}

export function sellClassPack(memberId: string, input: NewClassPack): Promise<ClassPack> {
  return store.change(async (writer) => {
    const pack = ClassPack.parse({
      id: ClassPackId.parse(crypto.randomUUID()),
      memberId,
      credits: input.credits,
      creditsUsed: 0,
      soldAt: new Date().toISOString(),
    });
    await writer.write(CLASS_PACKS, [...(await readPacks(writer)), pack]);
    return pack;
  });
}

export function storeSeedClassPacks(seeds: readonly ClassPack[]): Promise<void> {
  return store.change(async (writer) => {
    await writer.write(CLASS_PACKS, [...(await readPacks(writer)), ...ClassPack.array().parse(seeds)]);
  });
}

export function spendCredit(
  memberId: string,
): Promise<{ readonly ok: true; readonly packId: ClassPackId } | { readonly ok: false; readonly reason: "no-credits" }> {
  return store.change(async (writer) => {
    const result = spendOldestCredit(await readPacks(writer), memberId);
    if (!result.ok) return result;
    await writer.write(CLASS_PACKS, result.packs);
    return { ok: true, packId: result.packId };
  });
}

export function refundCredit(
  packId: ClassPackId,
): Promise<{ readonly ok: true } | { readonly ok: false; readonly reason: "unknown-pack" | "nothing-to-refund" }> {
  return store.change(async (writer) => {
    const result = refundCreditTo(await readPacks(writer), packId);
    if (!result.ok) return result;
    await writer.write(CLASS_PACKS, result.packs);
    return { ok: true };
  });
}
