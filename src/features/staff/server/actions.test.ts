import "server-only";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { signInToAccount } from "@/lib/server/auth";
import { setUpTestDatabase } from "@/lib/server/test-database";
import { submitNewStaffAccount } from "./actions";
import { createStaffAccount, setPasswordWithSetupLink } from "./repository";

const request = vi.hoisted(() => ({ headers: new Headers(), set: new Map<string, string>() }));

vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(request.headers),
  cookies: () =>
    Promise.resolve({
      set: (name: string, value: string) => {
        request.set.set(name, value);
      },
    }),
}));

vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

setUpTestDatabase();

beforeAll(() => {
  vi.stubEnv("BETTER_AUTH_SECRET", "a-test-secret-that-is-at-least-32-characters");
  vi.stubEnv("STUDIO_TIME_ZONE", "Australia/Melbourne");
});

beforeEach(() => {
  request.headers = new Headers();
  request.set.clear();
});

const FORGED_HOST = { host: "attacker.example", "x-forwarded-host": "attacker.example", "x-forwarded-proto": "http" };

async function signedInStaffWithForgedHost(): Promise<void> {
  const created = await createStaffAccount({ name: "Sam Staff", email: "sam@example.com" }, new Date());
  if (!created.ok) throw new Error("could not create a staff account");
  await setPasswordWithSetupLink(created.token, "staff-password", new Date());
  expect(await signInToAccount("staff", "sam@example.com", "staff-password")).toBe(true);
  const cookies = [...request.set].map(([name, value]) => `${name}=${value}`).join("; ");
  request.headers = new Headers({ ...FORGED_HOST, cookie: cookies });
}

async function addColleague(): Promise<string> {
  const form = new FormData();
  form.set("name", "Cy Coach");
  form.set("email", "cy@example.com");
  const added = await submitNewStaffAccount({ status: "idle" }, form);
  if (added.status !== "added") throw new Error(`adding a colleague gave ${added.status}`);
  return added.setupLink;
}

describe("a new staff account's setup link", () => {
  it("is on BETTER_AUTH_URL, whatever Host and X-Forwarded-Host the request claims", async () => {
    vi.stubEnv("BETTER_AUTH_URL", "https://gym.example.com/");
    await signedInStaffWithForgedHost();
    expect(await addColleague()).toMatch(/^https:\/\/gym\.example\.com\/setup\/[\w-]{40,}$/);
  });

  it("is on the Vercel deployment's own address when BETTER_AUTH_URL isn't set", async () => {
    vi.stubEnv("BETTER_AUTH_URL", undefined);
    vi.stubEnv("VERCEL_BRANCH_URL", "gym-git-a-branch.vercel.app");
    vi.stubEnv("VERCEL_URL", "gym-abc123.vercel.app");
    await signedInStaffWithForgedHost();
    expect(await addColleague()).toMatch(/^https:\/\/gym-git-a-branch\.vercel\.app\/setup\//);
  });
});
