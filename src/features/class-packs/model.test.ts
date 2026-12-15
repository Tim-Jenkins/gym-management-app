import { describe, expect, it } from "vitest";
import {
  ClassPack,
  ClassPackId,
  creditsLabel,
  parseNewClassPack,
  refundCreditTo,
  remainingCredits,
  spendOldestCredit,
  totalRemainingCredits,
} from "./model";

const CREDITS_ERROR = "Enter the number of credits as a whole number from 1 to 50";
const MARY = "1f1c1f2e-8a5b-4c1d-9e2f-0a1b2c3d4e5f";
const ADA = "2f1c1f2e-8a5b-4c1d-9e2f-0a1b2c3d4e5f";

function pack(id: string, soldAt: string, credits: number, creditsUsed = 0, memberId = MARY): ClassPack {
  return ClassPack.parse({ id, memberId, credits, creditsUsed, soldAt });
}

const older = pack("a1111111-8a5b-4c1d-9e2f-0a1b2c3d4e5f", "2026-01-01T09:00:00.000Z", 2);
const newer = pack("b2222222-8a5b-4c1d-9e2f-0a1b2c3d4e5f", "2026-02-01T09:00:00.000Z", 5);

describe("parseNewClassPack", () => {
  it.each([
    ["1", 1],
    [" 10 ", 10],
    ["50", 50],
  ])("reads %j as a pack of %i credits", (input, credits) => {
    expect(parseNewClassPack({ credits: input })).toEqual({ ok: true, value: { credits } });
  });

  it.each(["0", "51", "2.5", "", "abc", "-1", "0x10", "1e2", "+5", "10.0", "Infinity", null])("refuses %j with a field error", (input) => {
    expect(parseNewClassPack({ credits: input })).toEqual({ ok: false, fieldErrors: { credits: CREDITS_ERROR } });
  });
});

describe("credit balance", () => {
  it("adds up what is left in every pack", () => {
    const partlyUsed = pack("c3333333-8a5b-4c1d-9e2f-0a1b2c3d4e5f", "2026-03-01T09:00:00.000Z", 10, 4);
    expect(remainingCredits(partlyUsed)).toBe(6);
    expect(totalRemainingCredits([older, newer, partlyUsed])).toBe(13);
    expect(totalRemainingCredits([])).toBe(0);
  });

  it("refuses to store a pack that has used more credits than it holds", () => {
    expect(ClassPack.safeParse({ ...older, creditsUsed: 3 }).success).toBe(false);
  });
});

describe("spendOldestCredit", () => {
  it("takes the credit from the oldest pack that has one left, whatever the stored order", () => {
    const result = spendOldestCredit([newer, older], MARY);
    expect(result.ok && result.packId).toBe(older.id);
    expect(result.ok && result.packs.map((p) => [p.id, remainingCredits(p)])).toEqual([
      [newer.id, 5],
      [older.id, 1],
    ]);
  });

  it("moves on to the next pack once the oldest is used up", () => {
    const usedUp = { ...older, creditsUsed: 2 };
    const result = spendOldestCredit([usedUp, newer], MARY);
    expect(result.ok && result.packId).toBe(newer.id);
    expect(result.ok && totalRemainingCredits(result.packs)).toBe(4);
  });

  it("refuses when the member has no credits left", () => {
    expect(spendOldestCredit([{ ...older, creditsUsed: 2 }], MARY)).toEqual({ ok: false, reason: "no-credits" });
    expect(spendOldestCredit([], MARY)).toEqual({ ok: false, reason: "no-credits" });
  });

  it("never takes another member's credit", () => {
    const adas = pack("d4444444-8a5b-4c1d-9e2f-0a1b2c3d4e5f", "2025-01-01T09:00:00.000Z", 3, 0, ADA);
    expect(spendOldestCredit([adas], MARY)).toEqual({ ok: false, reason: "no-credits" });
    const result = spendOldestCredit([adas, newer], MARY);
    expect(result.ok && result.packId).toBe(newer.id);
  });
});

describe("refundCreditTo", () => {
  it("gives the credit back to the pack it came from", () => {
    const spent = spendOldestCredit([older, newer], MARY);
    if (!spent.ok) throw new Error("expected a credit to be spent");
    const refunded = refundCreditTo(spent.packs, spent.packId);
    expect(refunded.ok && refunded.packs.map((p) => [p.id, remainingCredits(p)])).toEqual([
      [older.id, 2],
      [newer.id, 5],
    ]);
  });

  it("refunds to the named pack even when an older pack has used credits", () => {
    const result = refundCreditTo([{ ...older, creditsUsed: 1 }, { ...newer, creditsUsed: 1 }], newer.id);
    expect(result.ok && result.packs.map((p) => remainingCredits(p))).toEqual([1, 5]);
  });

  it("refuses to refund a pack that has used nothing or does not exist", () => {
    expect(refundCreditTo([older], older.id)).toEqual({ ok: false, reason: "nothing-to-refund" });
    expect(refundCreditTo([older], ClassPackId.parse("e5555555-8a5b-4c1d-9e2f-0a1b2c3d4e5f"))).toEqual({
      ok: false,
      reason: "unknown-pack",
    });
  });
});

describe("creditsLabel", () => {
  it("uses the singular for one credit", () => {
    expect([0, 1, 2].map(creditsLabel)).toEqual(["0 credits", "1 credit", "2 credits"]);
  });
});
