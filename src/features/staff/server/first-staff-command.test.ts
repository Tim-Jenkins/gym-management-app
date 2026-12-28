import "server-only";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { setUpTestDatabase } from "@/lib/server/test-database";
import { createStaffAccount, findUsableSetupLink, listStaffAccounts, setPasswordWithSetupLink } from "./repository";

setUpTestDatabase();

beforeAll(() => {
  vi.stubEnv("BETTER_AUTH_SECRET", "a-test-secret-that-is-at-least-32-characters");
});

const COMMAND = path.resolve(import.meta.dirname, "../../../../scripts/create-first-staff.mjs");

function createFirstStaff(...args: string[]) {
  const env = { ...process.env, BETTER_AUTH_URL: "https://gym.example.com/" };
  Reflect.deleteProperty(env, "DATABASE_URL_UNPOOLED");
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

  it("refuses a missing name or a bad email", async () => {
    expect(createFirstStaff("--name", "", "--email", "jo@example.com").status).toBe(1);
    expect(createFirstStaff("--name", "Jo", "--email", "not-an-email").status).toBe(1);
    expect(await listStaffAccounts(new Date())).toEqual([]);
  });
});
