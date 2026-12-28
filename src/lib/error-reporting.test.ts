import { describe, expect, it } from "vitest";
import { errorReportingOptions } from "./error-reporting";

const DSN = "https://public-key@o0.ingest.sentry.io/0";
const PREVIEW = { dsn: DSN, vercelEnv: "preview", commitSha: "0123456789abcdef0123456789abcdef01234567", deploymentUrl: "gym-abc123.vercel.app" };

describe("error reporting", () => {
  it("reports a preview deployment's errors tagged with its commit, environment and address", () => {
    expect(errorReportingOptions(PREVIEW)).toEqual({
      enabled: true,
      dsn: DSN,
      environment: "preview",
      release: PREVIEW.commitSha,
      initialScope: { tags: { deployment: "gym-abc123.vercel.app" } },
      sendDefaultPii: false,
    });
  });

  it("reports production errors as production", () => {
    expect(errorReportingOptions({ ...PREVIEW, vercelEnv: "production" })).toMatchObject({ enabled: true, environment: "production" });
  });

  it.each([
    ["no DSN is set", { ...PREVIEW, dsn: undefined }],
    ["the DSN is empty", { ...PREVIEW, dsn: " " }],
    ["it runs outside Vercel, as dev, verify and CI do", { ...PREVIEW, vercelEnv: undefined }],
    ["it is a Vercel development build", { ...PREVIEW, vercelEnv: "development" }],
  ])("sends nothing when %s", (_case, settings) => {
    expect(errorReportingOptions(settings)).toEqual({ enabled: false });
  });

  it("still reports a deployment whose commit and address are unknown", () => {
    expect(errorReportingOptions({ dsn: DSN, vercelEnv: "preview", commitSha: undefined, deploymentUrl: undefined })).toEqual({
      enabled: true,
      dsn: DSN,
      environment: "preview",
      initialScope: { tags: { deployment: "unknown" } },
      sendDefaultPii: false,
    });
  });
});
