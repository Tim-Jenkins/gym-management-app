import "server-only";
import { eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { listMembers, signUpMember } from "@/features/members";
import { createAccount } from "@/lib/server/auth";
import { accountCredentials, accounts, staffSetupLinks } from "@/lib/server/schema";
import { databaseJoiningChanges } from "@/lib/server/store";
import { createAccountsAtTheSameMoment } from "@/lib/server/test-accounts";
import { setUpTestDatabase } from "@/lib/server/test-database";
import { createStaffAccount, findUsableSetupLink, hashSetupToken, listStaffAccounts, removeStaffAccount, setPasswordWithSetupLink } from "./repository";

vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ set: () => undefined }),
}));

setUpTestDatabase();

beforeAll(() => {
  vi.stubEnv("BETTER_AUTH_SECRET", "a-test-secret-that-is-at-least-32-characters");
});

const NOW = new Date("2026-12-28T09:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;

function later(days: number): Date {
  return new Date(NOW.getTime() + days * DAY_MS);
}

async function create(name = "Jo Coach", email = "jo@example.com") {
  const created = await createStaffAccount({ name, email }, NOW);
  if (!created.ok) throw new Error(`could not create ${email}`);
  return created;
}

async function credentialsOf(accountId: string) {
  return databaseJoiningChanges().select().from(accountCredentials).where(eq(accountCredentials.ownerId, accountId));
}

describe("creating a staff account", () => {
  it("stores a staff account with no password and a setup link stored only as a hash, expiring in 7 days", async () => {
    const created = await create();
    const [account] = await databaseJoiningChanges().select().from(accounts).where(eq(accounts.id, created.account.id));
    expect(account).toMatchObject({ name: "Jo Coach", email: "jo@example.com", kind: "staff" });
    expect(await credentialsOf(created.account.id)).toEqual([]);
    const links = await databaseJoiningChanges().select().from(staffSetupLinks);
    expect(links).toHaveLength(1);
    expect(links[0]?.tokenHash).toBe(hashSetupToken(created.token));
    expect(links[0]?.tokenHash).not.toContain(created.token);
    expect(created.expiresAt).toBe(later(7).toISOString());
    expect(await listStaffAccounts(NOW)).toEqual([{ ...created.account, setup: { status: "link-waiting", expiresAt: created.expiresAt } }]);
  });

  it("refuses an email any account already has, in any case", async () => {
    await create();
    expect(await createStaffAccount({ name: "Other Jo", email: "jo@example.com" }, NOW)).toEqual({ ok: false, reason: "duplicate" });
    expect(await databaseJoiningChanges().select().from(staffSetupLinks)).toHaveLength(1);
  });

  it("gives the duplicate result, and stores no link, when a member signs up with the email at the same moment", async () => {
    const [signedUp, created] = await createAccountsAtTheSameMoment(
      () => signUpMember({ name: "Jo Member", email: "jo@example.com" }, () => createAccount({ name: "Jo Member", email: "jo@example.com", password: "a-good-password" })),
      () => createStaffAccount({ name: "Jo Coach", email: "jo@example.com" }, NOW),
    );
    expect(signedUp.ok).toBe(true);
    expect(created).toEqual({ ok: false, reason: "duplicate" });
    expect(await databaseJoiningChanges().select().from(staffSetupLinks)).toEqual([]);
    expect(await databaseJoiningChanges().select().from(accounts)).toMatchObject([{ email: "jo@example.com", kind: "member" }]);
  });

  it("makes a member signing up with the email at the same moment get the duplicate result, and stores no member", async () => {
    const [created, signedUp] = await createAccountsAtTheSameMoment(
      () => createStaffAccount({ name: "Jo Coach", email: "jo@example.com" }, NOW),
      () => signUpMember({ name: "Jo Member", email: "jo@example.com" }, () => createAccount({ name: "Jo Member", email: "jo@example.com", password: "a-good-password" })),
    );
    expect(created.ok).toBe(true);
    expect(signedUp).toEqual({ ok: false, reason: "duplicate" });
    expect(await listMembers()).toEqual([]);
    expect(await databaseJoiningChanges().select().from(accounts)).toMatchObject([{ email: "jo@example.com", kind: "staff" }]);
  });

  it("gives each account a different link", async () => {
    const jo = await create();
    const sam = await create("Sam", "sam@example.com");
    expect(jo.token).not.toBe(sam.token);
  });
});

describe("using a setup link", () => {
  it("sets the password once, and the link can't be used again", async () => {
    const created = await create();
    expect(await findUsableSetupLink(created.token, NOW)).toEqual(created.account);
    expect(await setPasswordWithSetupLink(created.token, "a-good-password", later(1))).toEqual({ ok: true });
    const credentials = await credentialsOf(created.account.id);
    expect(credentials).toHaveLength(1);
    expect(credentials[0]?.providerId).toBe("credential");
    expect(credentials[0]?.password).not.toBe("a-good-password");

    expect(await findUsableSetupLink(created.token, later(1))).toBeUndefined();
    expect(await setPasswordWithSetupLink(created.token, "another-password", later(1))).toEqual({ ok: false, reason: "unusable" });
    expect(await credentialsOf(created.account.id)).toEqual(credentials);
    expect((await listStaffAccounts(later(1)))[0]?.setup).toEqual({ status: "password-set" });
  });

  it("lets only one of two uses at the same moment set the password", async () => {
    const created = await create();
    const results = await Promise.all([setPasswordWithSetupLink(created.token, "first-password", NOW), setPasswordWithSetupLink(created.token, "second-password", NOW)]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(await credentialsOf(created.account.id)).toHaveLength(1);
  });

  it("refuses a link once it has expired, and keeps the account without a password", async () => {
    const created = await create();
    expect(await findUsableSetupLink(created.token, later(7))).toBeUndefined();
    expect(await setPasswordWithSetupLink(created.token, "a-good-password", later(7))).toEqual({ ok: false, reason: "unusable" });
    expect(await credentialsOf(created.account.id)).toEqual([]);
    expect((await listStaffAccounts(later(7)))[0]?.setup).toEqual({ status: "link-expired" });
  });

  it("still works just before it expires", async () => {
    const created = await create();
    expect(await setPasswordWithSetupLink(created.token, "a-good-password", new Date(later(7).getTime() - 1))).toEqual({ ok: true });
  });

  it("refuses a token that was never issued", async () => {
    await create();
    expect(await findUsableSetupLink("not-a-real-token", NOW)).toBeUndefined();
    expect(await setPasswordWithSetupLink("not-a-real-token", "a-good-password", NOW)).toEqual({ ok: false, reason: "unusable" });
  });

  it("keeps the link when setting the password fails", async () => {
    const created = await create();
    await databaseJoiningChanges().insert(accountCredentials).values({
      id: crypto.randomUUID(),
      ownerId: created.account.id,
      providerId: "credential",
      providerAccountId: created.account.id,
      password: "set-some-other-way",
      createdAt: NOW,
      updatedAt: NOW,
    });
    await databaseJoiningChanges().execute(sql`create unique index one_credential_each on account_credentials (owner_id)`);
    try {
      await expect(setPasswordWithSetupLink(created.token, "a-good-password", NOW)).rejects.toThrow();
    } finally {
      await databaseJoiningChanges().execute(sql`drop index one_credential_each`);
    }
    expect(await findUsableSetupLink(created.token, NOW)).toEqual(created.account);
  });
});

describe("removing a staff account", () => {
  it("removes the account, its sign-in and its setup link", async () => {
    const jo = await create();
    const sam = await create("Sam", "sam@example.com");
    expect(await removeStaffAccount(sam.account.id, jo.account.id)).toEqual({ ok: true });
    expect((await listStaffAccounts(NOW)).map((account) => account.email)).toEqual(["jo@example.com"]);
    expect(await findUsableSetupLink(sam.token, NOW)).toBeUndefined();
    expect(await databaseJoiningChanges().select().from(staffSetupLinks)).toHaveLength(1);
  });

  it("refuses to remove your own account", async () => {
    const jo = await create();
    expect(await removeStaffAccount(jo.account.id, jo.account.id)).toEqual({ ok: false, reason: "self" });
    expect(await listStaffAccounts(NOW)).toHaveLength(1);
  });

  it("refuses an account that isn't staff or no longer exists", async () => {
    const jo = await create();
    expect(await removeStaffAccount(crypto.randomUUID(), jo.account.id)).toEqual({ ok: false, reason: "missing" });
  });

  it("keeps one of two staff who remove each other at the same moment", async () => {
    const jo = await create();
    const sam = await create("Sam", "sam@example.com");
    await Promise.all([removeStaffAccount(sam.account.id, jo.account.id), removeStaffAccount(jo.account.id, sam.account.id)]);
    expect(await listStaffAccounts(NOW)).toHaveLength(1);
  });
});
