import { captureRouterTransitionStart, init } from "@sentry/nextjs";
import { errorReportingOptions } from "@/lib/error-reporting";

const options = errorReportingOptions({
  dsn: process.env["NEXT_PUBLIC_SENTRY_DSN"],
  vercelEnv: process.env["NEXT_PUBLIC_VERCEL_ENV"],
  commitSha: process.env["NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA"],
  deploymentUrl: process.env["NEXT_PUBLIC_VERCEL_URL"],
});
if (options.enabled) init(options);

export const onRouterTransitionStart = captureRouterTransitionStart;
