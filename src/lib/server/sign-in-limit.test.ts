import "server-only";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { SIGN_IN_FAILURE_LIMITS } from "@/lib/sign-in-limit";
import { setUpTestDatabase } from "./test-database";

const request = vi.hoisted(() => ({ forwardedFor: "203.0.113.7", cookiesSet: new Array<string>() }));

vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers({ "x-forwarded-for": request.forwardedFor })),
  cookies: () =>
    Promise.resolve({
      set: (name: string) => {
        request.cookiesSet.push(name);
      },
    }),
}));

setUpTestDatabase();

beforeAll(() => {
  vi.stubEnv("BETTER_AUTH_SECRET", "a-test-secret-that-is-at-least-32-characters");
  vi.stubEnv("STUDIO_TIME_ZONE", "Australia/Melbourne");
});

const ATTACKER = "203.0.113.7";
const ADA = { name: "Ada Lovelace", email: "ada@example.com", password: "ada-password" };
const START = new Date("2026-12-28T09:00:00.000Z");

function minutesAfterStart(minutes: number): Date {
  return new Date(START.getTime() + minutes * 60_000);
}

beforeEach(async () => {
  request.forwardedFor = ATTACKER;
  request.cookiesSet = [];
  const { createAccount } = await import("./auth");
  const created = await createAccount(ADA);
  if (!created.ok) throw new Error("could not sign up Ada");
});

async function signIn(email: string, password: string, now: Date, from = ATTACKER) {
  const { signInWithinLimits } = await import("./sign-in-limit");
  request.forwardedFor = from;
  return signInWithinLimits("member", email, password, now);
}

async function failRepeatedly(email: string, times: number, from = ATTACKER) {
  for (let attempt = 0; attempt < times; attempt += 1) expect(await signIn(email, "wrong-password", START, from)).toBe("refused");
}

async function storedFailures() {
  const { database } = await import("./database");
  const { signInFailures } = await import("./schema");
  return database().select().from(signInFailures);
}

describe("signing in within the limits", () => {
  it("refuses even the right password after 5 wrong ones for that email from that client, without checking it", async () => {
    await failRepeatedly(ADA.email, SIGN_IN_FAILURE_LIMITS.forEmailFromOneClient);
    expect(await signIn(ADA.email, ADA.password, minutesAfterStart(1))).toBe("limited");
    expect(request.cookiesSet).toEqual([]);
    expect(await storedFailures()).toHaveLength(SIGN_IN_FAILURE_LIMITS.forEmailFromOneClient);
  });

  it("lets the right password in once the window has passed", async () => {
    await failRepeatedly(ADA.email, SIGN_IN_FAILURE_LIMITS.forEmailFromOneClient);
    expect(await signIn(ADA.email, ADA.password, minutesAfterStart(14))).toBe("limited");
    expect(await signIn(ADA.email, ADA.password, minutesAfterStart(15))).toBe("signed-in");
    expect(request.cookiesSet).toContain("better-auth.session_token");
    expect(await storedFailures()).toEqual([]);
  });

  it("lets Ada in from her own client while someone else is hammering her email", async () => {
    await failRepeatedly(ADA.email, SIGN_IN_FAILURE_LIMITS.forEmailFromOneClient);
    expect(await signIn(ADA.email, "wrong-password", minutesAfterStart(1))).toBe("limited");
    expect(await signIn(ADA.email, ADA.password, minutesAfterStart(1), "198.51.100.4")).toBe("signed-in");
  });

  it("treats an email with no account exactly like one with an account", async () => {
    await failRepeatedly("nobody@example.com", SIGN_IN_FAILURE_LIMITS.forEmailFromOneClient);
    expect(await signIn("nobody@example.com", "wrong-password", minutesAfterStart(1))).toBe("limited");
  });

  it("does not count refused-while-limited attempts, so the limit lifts 15 minutes after the last real failure", async () => {
    await failRepeatedly(ADA.email, SIGN_IN_FAILURE_LIMITS.forEmailFromOneClient);
    for (let minute = 1; minute < 15; minute += 1) expect(await signIn(ADA.email, "wrong-password", minutesAfterStart(minute))).toBe("limited");
    expect(await storedFailures()).toHaveLength(SIGN_IN_FAILURE_LIMITS.forEmailFromOneClient);
    expect(await signIn(ADA.email, ADA.password, minutesAfterStart(15))).toBe("signed-in");
  });

  it("forgets this client's failures for the email when the right password gets in, and drops old failures", async () => {
    await failRepeatedly(ADA.email, SIGN_IN_FAILURE_LIMITS.forEmailFromOneClient - 1);
    await failRepeatedly(ADA.email, 1, "198.51.100.4");
    expect(await signIn(ADA.email, ADA.password, minutesAfterStart(1))).toBe("signed-in");
    expect((await storedFailures()).map((failure) => failure.client)).toEqual(["198.51.100.4"]);
    expect(await signIn("nobody@example.com", "wrong-password", minutesAfterStart(20))).toBe("refused");
    expect((await storedFailures()).map((failure) => failure.email)).toEqual(["nobody@example.com"]);
  });

  it("holds back one client trying many emails", async () => {
    for (let index = 0; index < SIGN_IN_FAILURE_LIMITS.fromOneClient; index += 1) await failRepeatedly(`person${String(index)}@example.com`, 1);
    expect(await signIn(ADA.email, ADA.password, minutesAfterStart(1))).toBe("limited");
    expect(await signIn(ADA.email, ADA.password, minutesAfterStart(1), "198.51.100.4")).toBe("signed-in");
  });

  it("counts every failure when wrong passwords arrive at once", async () => {
    await Promise.all(Array.from({ length: 8 }, () => signIn(ADA.email, "wrong-password", START)));
    expect(await storedFailures()).toHaveLength(SIGN_IN_FAILURE_LIMITS.forEmailFromOneClient);
  });
});
