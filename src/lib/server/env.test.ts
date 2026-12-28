import "server-only";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { studioInTimeZone } from "@/lib/studio-time-zone-for-tests";
import { checkEnvAtStartup, readAppUrl, readDemoPassword } from "./env";

studioInTimeZone("Australia/Melbourne");

beforeEach(() => {
  process.env["DATABASE_URL"] = "postgres://postgres@127.0.0.1:5432/gym";
  process.env["BETTER_AUTH_SECRET"] = "a-test-secret-that-is-at-least-32-characters";
});

describe("the settings checked when the app starts", () => {
  it("accept an IANA studio time zone", () => {
    expect(() => {
      checkEnvAtStartup();
    }).not.toThrow();
  });

  it.each([
    ["missing", undefined],
    ["not a time zone", "Mars/Olympus_Mons"],
  ])("stop the app when STUDIO_TIME_ZONE is %s, naming the setting", (_case, value) => {
    if (value === undefined) Reflect.deleteProperty(process.env, "STUDIO_TIME_ZONE");
    else process.env["STUDIO_TIME_ZONE"] = value;
    expect(() => {
      checkEnvAtStartup();
    }).toThrow(/STUDIO_TIME_ZONE/);
  });

  it("stop the app when DATABASE_URL is missing, naming the setting", () => {
    Reflect.deleteProperty(process.env, "DATABASE_URL");
    expect(() => {
      checkEnvAtStartup();
    }).toThrow(/DATABASE_URL/);
  });

  it.each([
    ["missing", undefined],
    ["too short to be secret", "short"],
  ])("stop the app when BETTER_AUTH_SECRET is %s, naming the setting", (_case, value) => {
    if (value === undefined) Reflect.deleteProperty(process.env, "BETTER_AUTH_SECRET");
    else process.env["BETTER_AUTH_SECRET"] = value;
    expect(() => {
      checkEnvAtStartup();
    }).toThrow(/BETTER_AUTH_SECRET/);
  });
});

describe("the demo password", () => {
  it("is read from DEMO_PASSWORD", () => {
    process.env["DEMO_PASSWORD"] = "a-demo-password";
    expect(readDemoPassword()).toEqual({ ok: true, password: "a-demo-password" });
  });

  it.each([
    ["missing", undefined, /Set DEMO_PASSWORD/],
    ["too short for an account password", "short", /at least 8 characters/],
    ["too long for an account password", "x".repeat(129), /128 characters or fewer/],
  ])("is refused with a message naming DEMO_PASSWORD when it is %s", (_case, value, message) => {
    if (value === undefined) Reflect.deleteProperty(process.env, "DEMO_PASSWORD");
    else process.env["DEMO_PASSWORD"] = value;
    const read = readDemoPassword();
    expect(read.ok).toBe(false);
    if (read.ok) return;
    expect(read.message).toMatch(message);
    expect(read.message).toMatch(/DEMO_PASSWORD/);
  });

  it("is not needed for the app to start", () => {
    Reflect.deleteProperty(process.env, "DEMO_PASSWORD");
    expect(() => {
      checkEnvAtStartup();
    }).not.toThrow();
  });
});

describe("the app's address, used for setup links and by Better Auth", () => {
  beforeEach(() => {
    for (const name of ["BETTER_AUTH_URL", "VERCEL_BRANCH_URL", "VERCEL_URL", "PORT"]) vi.stubEnv(name, undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("is BETTER_AUTH_URL's origin when it is set, even on Vercel", () => {
    vi.stubEnv("BETTER_AUTH_URL", "https://gym.example.com/api/auth/");
    vi.stubEnv("VERCEL_BRANCH_URL", "gym-git-main.vercel.app");
    vi.stubEnv("VERCEL_URL", "gym-abc123.vercel.app");
    expect(readAppUrl()).toBe("https://gym.example.com");
  });

  it("is the Vercel branch address on a preview, then the deployment's own address", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL_URL", "gym-abc123.vercel.app");
    expect(readAppUrl()).toBe("https://gym-abc123.vercel.app");
    vi.stubEnv("VERCEL_BRANCH_URL", "gym-git-a-branch.vercel.app");
    expect(readAppUrl()).toBe("https://gym-git-a-branch.vercel.app");
    expect(() => {
      checkEnvAtStartup();
    }).not.toThrow();
  });

  it("is the local server's address in development, on the port next dev chose", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(readAppUrl()).toBe("http://localhost:3000");
    vi.stubEnv("PORT", "3005");
    expect(readAppUrl()).toBe("http://localhost:3005");
  });

  it("stops a production app with no address configured, naming BETTER_AUTH_URL", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(() => {
      checkEnvAtStartup();
    }).toThrow(/Set BETTER_AUTH_URL/);
  });

  it.each(["gym.example.com", "ftp://gym.example.com", ""])("stops the app when BETTER_AUTH_URL is %j, naming the setting", (value) => {
    vi.stubEnv("BETTER_AUTH_URL", value);
    expect(() => {
      checkEnvAtStartup();
    }).toThrow(/BETTER_AUTH_URL must be the app's public address/);
  });
});
