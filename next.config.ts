import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

const config: NextConfig = {
  reactStrictMode: true,
  typedRoutes: true,
  distDir: process.env["NEXT_DIST_DIR"] ?? ".next",
};

const canUploadToSentry = (process.env["SENTRY_AUTH_TOKEN"] ?? "") !== "";

export default withSentryConfig(config, {
  telemetry: false,
  silent: !canUploadToSentry,
  sourcemaps: { disable: !canUploadToSentry },
  release: { create: canUploadToSentry, finalize: canUploadToSentry },
});
