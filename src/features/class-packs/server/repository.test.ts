import "server-only";
import { setUpTestDatabase } from "@/lib/server/test-database";
import { describe, expect, it } from "vitest";
import { signUpMember } from "@/features/members";
import { insertTestMemberAccount } from "@/lib/server/test-accounts";
import { creditBalance, listClassPacks, refundCredit, sellClassPack, spendCredit } from "./repository";

setUpTestDatabase();

async function memberWithPack(credits: number) {
  const added = await signUpMember({ name: "Mia", email: "mia@example.com" }, insertTestMemberAccount("mia@example.com"));
  if (!added.ok) throw new Error("could not add Mia");
  const pack = await sellClassPack(added.member.id, { credits });
  return { memberId: added.member.id, pack };
}

describe("credits spent at the same moment", () => {
  it("spends each credit once and refuses the spends left over", async () => {
    const { memberId } = await memberWithPack(5);
    const spends = await Promise.all(Array.from({ length: 8 }, () => spendCredit(memberId)));
    expect(spends.filter((spend) => spend.ok)).toHaveLength(5);
    expect(await creditBalance(memberId)).toBe(0);
    expect((await listClassPacks(memberId)).map((pack) => pack.creditsUsed)).toEqual([5]);
  });

  it("keeps every refund made while other credits are being spent", async () => {
    const { memberId, pack } = await memberWithPack(10);
    for (let spent = 0; spent < 4; spent += 1) await spendCredit(memberId);
    await Promise.all([refundCredit(pack.id), refundCredit(pack.id), spendCredit(memberId), spendCredit(memberId), spendCredit(memberId)]);
    expect((await listClassPacks(memberId)).map((stored) => stored.creditsUsed)).toEqual([5]);
  });
});
