import "server-only";
import { accounts } from "@/lib/server/schema";
import { databaseJoiningChanges } from "@/lib/server/store";
import { setUpTestDatabase } from "@/lib/server/test-database";
import { describe, expect, it, vi } from "vitest";
import { addMember, getMemberForAccount, listMembers, signUpMember } from "./repository";

setUpTestDatabase();

function add(name: string, email = `${name.toLowerCase()}@example.com`) {
  return addMember({ name, email, membership: null });
}

describe("members added at the same moment", () => {
  it("keeps every member", async () => {
    const results = await Promise.all(["Ana", "Ben", "Cy", "Dee", "Eve"].map((name) => add(name)));
    expect(results.every((result) => result.ok)).toBe(true);
    expect((await listMembers()).map((member) => member.name).sort()).toEqual(["Ana", "Ben", "Cy", "Dee", "Eve"]);
  });

  it("stores one member when the same email is added twice at once", async () => {
    const results = await Promise.all([add("Ana", "ana@example.com"), add("Another Ana", "ana@example.com")]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(await listMembers()).toHaveLength(1);
  });
});

function insertAccount(email: string) {
  return async () => {
    const id = crypto.randomUUID();
    const now = new Date();
    await databaseJoiningChanges().transaction(async (tx) => {
      await tx.insert(accounts).values({ id, name: email, email, emailVerified: false, createdAt: now, updatedAt: now });
    });
    return { ok: true as const, accountId: id };
  };
}

async function storedAccounts() {
  return databaseJoiningChanges().select().from(accounts);
}

describe("signing up a member", () => {
  it("stores the member linked to the account created with it", async () => {
    const result = await signUpMember({ name: "Ana", email: "ana@example.com" }, insertAccount("ana@example.com"));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.member).toMatchObject({ name: "Ana", email: "ana@example.com", accountId: result.account.accountId, membership: null });
    expect(await getMemberForAccount(result.account.accountId)).toEqual(result.member);
  });

  it("refuses an email a member already has without creating an account", async () => {
    await add("Ana", "ana@example.com");
    const createAccount = vi.fn(insertAccount("ana@example.com"));
    expect(await signUpMember({ name: "Other Ana", email: "ana@example.com" }, createAccount)).toEqual({ ok: false, reason: "duplicate" });
    expect(createAccount).not.toHaveBeenCalled();
    expect(await listMembers()).toHaveLength(1);
  });

  it("stores no member when the account is refused", async () => {
    expect(await signUpMember({ name: "Ana", email: "ana@example.com" }, () => Promise.resolve({ ok: false, reason: "duplicate" }))).toEqual({
      ok: false,
      reason: "duplicate",
    });
    expect(await listMembers()).toEqual([]);
  });

  it("keeps no account when the member can't be stored, because both are one change", async () => {
    await expect(signUpMember({ name: "Nul\u0000Byte", email: "nul@example.com" }, insertAccount("nul@example.com"))).rejects.toThrow();
    expect(await storedAccounts()).toEqual([]);
    expect(await listMembers()).toEqual([]);
  });
});
