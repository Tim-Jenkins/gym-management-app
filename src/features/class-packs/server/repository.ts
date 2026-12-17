import "server-only";
import { readCollection, writeCollection } from "@/lib/server/json-store";
import { ClassPack, ClassPackId, type NewClassPack, oldestFirst, refundCreditTo, spendOldestCredit, totalRemainingCredits } from "../model";

const COLLECTION = "class-packs";

let lastChange: Promise<unknown> = Promise.resolve();

function oneChangeAtATime<T>(change: () => Promise<T>): Promise<T> {
  const result = lastChange.then(change);
  lastChange = result.catch(() => undefined);
  return result;
}

async function readPacks(): Promise<ClassPack[]> {
  return readCollection(COLLECTION, ClassPack);
}

export async function listClassPacks(memberId: string): Promise<ClassPack[]> {
  return oldestFirst((await readPacks()).filter((pack) => pack.memberId === memberId));
}

export async function creditBalance(memberId: string): Promise<number> {
  return totalRemainingCredits(await listClassPacks(memberId));
}

export function sellClassPack(memberId: string, input: NewClassPack): Promise<ClassPack> {
  return oneChangeAtATime(async () => {
    const pack = ClassPack.parse({
      id: ClassPackId.parse(crypto.randomUUID()),
      memberId,
      credits: input.credits,
      creditsUsed: 0,
      soldAt: new Date().toISOString(),
    });
    await writeCollection(COLLECTION, [...(await readPacks()), pack]);
    return pack;
  });
}

export function storeSeedClassPacks(seeds: readonly ClassPack[]): Promise<void> {
  return oneChangeAtATime(async () => {
    await writeCollection(COLLECTION, [...(await readPacks()), ...ClassPack.array().parse(seeds)]);
  });
}

export function spendCredit(
  memberId: string,
): Promise<{ readonly ok: true; readonly packId: ClassPackId } | { readonly ok: false; readonly reason: "no-credits" }> {
  return oneChangeAtATime(async () => {
    const result = spendOldestCredit(await readPacks(), memberId);
    if (!result.ok) return result;
    await writeCollection(COLLECTION, result.packs);
    return { ok: true, packId: result.packId };
  });
}

export function refundCredit(
  packId: ClassPackId,
): Promise<{ readonly ok: true } | { readonly ok: false; readonly reason: "unknown-pack" | "nothing-to-refund" }> {
  return oneChangeAtATime(async () => {
    const result = refundCreditTo(await readPacks(), packId);
    if (!result.ok) return result;
    await writeCollection(COLLECTION, result.packs);
    return { ok: true };
  });
}
