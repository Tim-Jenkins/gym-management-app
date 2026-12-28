import { afterEach, describe, expect, it } from "vitest";
import { GET } from "./route";

const before = { vercelEnv: process.env["VERCEL_ENV"], vercelUrl: process.env["VERCEL_URL"] };

function restore(name: string, value: string | undefined): void {
  if (value === undefined) Reflect.deleteProperty(process.env, name);
  else process.env[name] = value;
}

afterEach(() => {
  restore("VERCEL_ENV", before.vercelEnv);
  restore("VERCEL_URL", before.vercelUrl);
});

describe("the deliberate error", () => {
  it.each([
    ["outside Vercel", undefined],
    ["in production", "production"],
  ])("doesn't exist %s", (_case, vercelEnv) => {
    restore("VERCEL_ENV", vercelEnv);
    expect(GET().status).toBe(404);
  });

  it("throws on a preview, naming the deployment", () => {
    process.env["VERCEL_ENV"] = "preview";
    process.env["VERCEL_URL"] = "gym-abc123.vercel.app";
    expect(() => GET()).toThrow("Deliberate error to check error reporting on gym-abc123.vercel.app");
  });
});
