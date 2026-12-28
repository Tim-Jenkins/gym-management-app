import "server-only";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { readAppUrl } from "@/lib/server/env";
import { setUpTestDatabase } from "@/lib/server/test-database";
import { createStaffAccount, findUsableSetupLink, listStaffAccounts, setPasswordWithSetupLink } from "./repository";

setUpTestDatabase();

beforeAll(() => {
  vi.stubEnv("BETTER_AUTH_SECRET", "a-test-secret-that-is-at-least-32-characters");
});

const COMMAND = path.resolve(import.meta.dirname, "../../../../scripts/create-first-staff.mjs");

const ADDRESS_SETTINGS = ["BETTER_AUTH_URL", "VERCEL_BRANCH_URL", "VERCEL_URL"] as const;

type AddressSettings = Partial<Record<(typeof ADDRESS_SETTINGS)[number], string>>;

function createFirstStaff(...args: string[]) {
  return createFirstStaffAt({ BETTER_AUTH_URL: "https://gym.example.com/" }, ...args);
}

function createFirstStaffAt(address: AddressSettings, ...args: string[]) {
  const env = { ...process.env };
  for (const name of ["DATABASE_URL_UNPOOLED", "PORT", ...ADDRESS_SETTINGS]) Reflect.deleteProperty(env, name);
  Object.assign(env, address);
  const ran = spawnSync(process.execPath, [COMMAND, ...args], { encoding: "utf8", env });
  return { status: ran.status, stdout: ran.stdout, stderr: ran.stderr };
}

function setupToken(stdout: string): string {
  const token = /https:\/\/gym\.example\.com\/setup\/([\w-]+)\n/.exec(stdout)?.[1];
  if (token === undefined) throw new Error(`no setup link in: ${stdout}`);
  return token;
}

describe("npm run create-first-staff", () => {
  it("creates the first staff account on an empty database, with a setup link the app accepts once", async () => {
    const ran = createFirstStaff("--name", " Jo Coach ", "--email", "Jo@Example.com");
    expect(ran.status).toBe(0);
    const token = setupToken(ran.stdout);
    const staff = await listStaffAccounts(new Date());
    expect(staff.map(({ name, email, setup }) => ({ name, email, setup: setup.status }))).toEqual([{ name: "Jo Coach", email: "jo@example.com", setup: "link-waiting" }]);
    expect(await findUsableSetupLink(token, new Date())).toEqual({ id: staff[0]?.id, name: "Jo Coach", email: "jo@example.com" });
    expect(await setPasswordWithSetupLink(token, "a-good-password", new Date())).toEqual({ ok: true });
    expect(await setPasswordWithSetupLink(token, "a-good-password", new Date())).toEqual({ ok: false, reason: "unusable" });
  });

  it("gives a link that expires after 7 days", async () => {
    const token = setupToken(createFirstStaff("--name", "Jo", "--email", "jo@example.com").stdout);
    const eightDaysOn = new Date(Date.now() + 8 * 24 * 60 * 60 * 1000);
    expect(await setPasswordWithSetupLink(token, "a-good-password", eightDaysOn)).toEqual({ ok: false, reason: "unusable" });
  });

  it("refuses once a staff account exists, and creates nothing", async () => {
    await createStaffAccount({ name: "Sam", email: "sam@example.com" }, new Date());
    const ran = createFirstStaff("--name", "Jo", "--email", "jo@example.com");
    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain("a staff account already exists");
    expect((await listStaffAccounts(new Date())).map((account) => account.email)).toEqual(["sam@example.com"]);
  });

  it.each<AddressSettings>([
    { BETTER_AUTH_URL: "https://gym.example.com/api/auth", VERCEL_BRANCH_URL: "gym-git-main.vercel.app" },
    { VERCEL_BRANCH_URL: "gym-git-a-branch.vercel.app", VERCEL_URL: "gym-abc123.vercel.app" },
    { VERCEL_URL: "gym-abc123.vercel.app" },
    {},
  ])("prints a link on the address the app uses, given %j", (address) => {
    vi.stubEnv("PORT", undefined);
    for (const name of ADDRESS_SETTINGS) vi.stubEnv(name, address[name]);
    const ran = createFirstStaffAt(address, "--name", "Jo", "--email", "jo@example.com");
    expect(ran.status).toBe(0);
    expect(/\n(\S+)\/setup\/[\w-]+\n/.exec(ran.stdout)?.[1]).toBe(readAppUrl());
  });

  it("refuses a BETTER_AUTH_URL that isn't an address, before creating anything", async () => {
    const ran = createFirstStaffAt({ BETTER_AUTH_URL: "gym.example.com" }, "--name", "Jo", "--email", "jo@example.com");
    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain("BETTER_AUTH_URL must be the app's public address");
    expect(await listStaffAccounts(new Date())).toEqual([]);
  });

  it("refuses a missing name or a bad email", async () => {
    expect(createFirstStaff("--name", "", "--email", "jo@example.com").status).toBe(1);
    expect(createFirstStaff("--name", "Jo", "--email", "not-an-email").status).toBe(1);
    expect(await listStaffAccounts(new Date())).toEqual([]);
  });
});
