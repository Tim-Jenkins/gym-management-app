import "server-only";
import * as Sentry from "@sentry/nextjs";
import { errorReportingOptions } from "@/lib/error-reporting";

export function startErrorReporting(): void {
  const options = errorReportingOptions({
    dsn: process.env["NEXT_PUBLIC_SENTRY_DSN"],
    vercelEnv: process.env["VERCEL_ENV"],
    commitSha: process.env["VERCEL_GIT_COMMIT_SHA"],
    deploymentUrl: process.env["VERCEL_URL"],
  });
  if (options.enabled) Sentry.init(options);
}
