import { captureRequestError } from "@sentry/nextjs";

export async function register(): Promise<void> {
  if (process.env["NEXT_RUNTIME"] !== "nodejs") return;
  const { startErrorReporting } = await import("@/lib/server/error-reporting");
  startErrorReporting();
  const { checkEnvAtStartup } = await import("@/lib/server/env");
  checkEnvAtStartup();
}

export const onRequestError = captureRequestError;
