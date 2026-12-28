import "server-only";
import { eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { creditBalance } from "@/features/class-packs";
import { listClassTypes } from "@/features/class-types";
import { listMembers, signUpMember } from "@/features/members";
import { listSessions } from "@/features/sessions";
import { createAccountWithoutPassword, signInToAccount } from "@/lib/server/auth";
import { database } from "@/lib/server/database";
import { accountCredentials, accounts, accountSessions } from "@/lib/server/schema";
import { createAccountsAtTheSameMoment, insertTestMemberAccount } from "@/lib/server/test-accounts";
import { setUpTestDatabase } from "@/lib/server/test-database";
import { studioInTimeZone } from "@/lib/studio-time-zone-for-tests";
import { createStaffAccount } from "@/features/staff";
import { demoMembers } from "../model";
import { loadDemoDataIntoEmptyGym } from "./load";

vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ set: () => undefined }),
}));

studioInTimeZone("UTC");

setUpTestDatabase();

beforeAll(() => {
  vi.stubEnv("BETTER_AUTH_SECRET", "a-test-secret-that-is-at-least-32-characters");
});

const DEMO_PASSWORD = "a-demo-password";

function signUpRealPerson() {
  return signUpMember({ name: "Real Person", email: "real@example.com" }, insertTestMemberAccount("real@example.com"));
}

function load() {
  return loadDemoDataIntoEmptyGym(new Date(), DEMO_PASSWORD);
}

async function storedCounts() {
  return {
    members: (await listMembers()).length,
    classTypes: (await listClassTypes()).length,
    sessions: (await listSessions()).length,
    memberAccounts: (await database().select().from(accounts).where(eq(accounts.kind, "member"))).length,
  };
}

async function membersTableLockedByAChange(): Promise<boolean> {
  const { rows } = await database().execute(
    sql`select 1 from pg_locks join pg_class on pg_class.oid = pg_locks.relation where pg_locks.database = (select oid from pg_database where datname = current_database()) and pg_class.relname = 'members' and pg_locks.mode = 'ShareRowExclusiveLock' and pg_locks.granted`,
  );
  return rows.length > 0;
}

describe("loadDemoDataIntoEmptyGym", () => {
  it("fills an empty gym with 12 members, 5 class types and 37 sessions, class packs and a membership with a last day", async () => {
    const result = await load();
    expect(result).toEqual({ ok: true, loaded: { members: 12, classTypes: 5, sessions: 37 } });
    const members = await listMembers();
    expect(members.filter((member) => member.membership?.lastDay !== null && member.membership?.lastDay !== undefined)).toHaveLength(1);
    const balances = await Promise.all(members.filter((member) => member.membership === null).map((member) => creditBalance(member.id)));
    expect(balances).toContain(1);
  });

  it("gives every demo member an account they sign in to with the demo password, without signing anyone in", async () => {
    await load();
    const members = await listMembers();
    const memberAccounts = await database().select().from(accounts).where(eq(accounts.kind, "member"));
    expect(memberAccounts).toHaveLength(12);
    expect(new Set(members.map((member) => member.accountId))).toEqual(new Set(memberAccounts.map((account) => account.id)));
    expect(members.every((member) => memberAccounts.find((account) => account.id === member.accountId)?.email === member.email)).toBe(true);
    expect(await database().select().from(accountCredentials)).toHaveLength(12);
    expect(await database().select().from(accountSessions)).toEqual([]);
    const [first, second] = members;
    if (first === undefined || second === undefined) throw new Error("demo data loaded fewer than two members");
    expect(await signInToAccount("member", first.email, DEMO_PASSWORD)).toBe(true);
    expect(await signInToAccount("member", second.email, DEMO_PASSWORD)).toBe(true);
    expect(await signInToAccount("member", first.email, "not-the-demo-password")).toBe(false);
  });

  it("loads once when asked twice at the same moment, on separate database connections", async () => {
    const results = await Promise.all([load(), load(), load()]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.filter((result) => !result.ok)).toEqual([
      { ok: false, reason: "not-empty" },
      { ok: false, reason: "not-empty" },
    ]);
    expect(await storedCounts()).toEqual({ members: 12, classTypes: 5, sessions: 37, memberAccounts: 12 });
  });

  it("makes a member added while demo data is loading wait until it has loaded, and keeps them", async () => {
    const loading = load();
    while (!(await membersTableLockedByAChange())) await new Promise((resolve) => setImmediate(resolve));
    const added = await signUpRealPerson();
    expect(await loading).toMatchObject({ ok: true });
    expect(added.ok).toBe(true);
    expect((await listMembers()).length).toBe(13);
  });

  it("loads nothing into a gym that already has a member", async () => {
    await signUpRealPerson();
    expect(await load()).toEqual({ ok: false, reason: "not-empty" });
    expect(await storedCounts()).toEqual({ members: 1, classTypes: 0, sessions: 0, memberAccounts: 1 });
  });

  it("loads into a gym that has only staff accounts", async () => {
    await createAccountWithoutPassword({ name: "Fran Front-Desk", email: "fran@studio.example", kind: "staff" });
    expect(await load()).toMatchObject({ ok: true });
  });

  it("loads nothing at all, not even the class types it adds first, when an account already uses a demo member's email", async () => {
    await createAccountWithoutPassword({ name: "Leo the coach", email: "leo.fischer@example.com", kind: "staff" });
    expect(await load()).toEqual({ ok: false, reason: "email-taken", email: "leo.fischer@example.com" });
    expect(await storedCounts()).toEqual({ members: 0, classTypes: 0, sessions: 0, memberAccounts: 0 });
    expect(await database().select().from(accountCredentials)).toEqual([]);
  });

  it("loads nothing, and says the email is taken, when staff create an account with a demo member's email at the same moment", async () => {
    const [firstDemoMember] = demoMembers(new Date());
    if (firstDemoMember === undefined) throw new Error("there are no demo members");
    const [created, loaded] = await createAccountsAtTheSameMoment(
      () => createStaffAccount({ name: "Coach", email: firstDemoMember.email }, new Date()),
      () => load(),
    );
    expect(created.ok).toBe(true);
    expect(loaded).toEqual({ ok: false, reason: "email-taken", email: firstDemoMember.email });
    expect(await storedCounts()).toEqual({ members: 0, classTypes: 0, sessions: 0, memberAccounts: 0 });
  });

  it("makes staff creating an account with a demo member's email at the same moment get the duplicate result", async () => {
    const [firstDemoMember] = demoMembers(new Date());
    if (firstDemoMember === undefined) throw new Error("there are no demo members");
    const [loaded, created] = await createAccountsAtTheSameMoment(
      () => load(),
      () => createStaffAccount({ name: "Coach", email: firstDemoMember.email }, new Date()),
    );
    expect(loaded).toMatchObject({ ok: true });
    expect(created).toEqual({ ok: false, reason: "duplicate" });
  });
});
