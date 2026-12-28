import "server-only";
import { z } from "zod";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "@/lib/account-password";
import { STUDIO_TIME_ZONE_SETTING, StudioTimeZone } from "@/lib/studio-time";

const EnvSchema = z.object({
  DATABASE_URL: z.string("Set DATABASE_URL to a Postgres connection string. `npm run dev` starts a local database and sets it for you.").min(1),
  BUILD_ID: z.string().min(1).optional(),
});

const VercelDeploymentCommit = z.object({ VERCEL: z.literal("1"), VERCEL_GIT_COMMIT_SHA: z.string().min(1) });

function buildId(configured: string | undefined): string {
  if (configured !== undefined) return configured;
  const vercel = VercelDeploymentCommit.safeParse({ VERCEL: process.env["VERCEL"], VERCEL_GIT_COMMIT_SHA: process.env["VERCEL_GIT_COMMIT_SHA"] });
  return vercel.success ? vercel.data.VERCEL_GIT_COMMIT_SHA : "dev";
}

const AuthSecret = z
  .string("Set BETTER_AUTH_SECRET to a random string of at least 32 characters, e.g. from `openssl rand -base64 32`. `next dev` takes a non-secret default from .env.development.")
  .min(32, "BETTER_AUTH_SECRET must be at least 32 characters long. Generate one with `openssl rand -base64 32`.");

const StartupEnvSchema = EnvSchema.extend({
  [STUDIO_TIME_ZONE_SETTING]: StudioTimeZone,
  BETTER_AUTH_SECRET: AuthSecret,
});

export type Env = {
  readonly databaseUrl: string;
  readonly buildId: string;
};

export function readEnv(): Env {
  const parsed = EnvSchema.parse({
    DATABASE_URL: process.env["DATABASE_URL"],
    BUILD_ID: process.env["BUILD_ID"],
  });
  return { databaseUrl: parsed.DATABASE_URL, buildId: buildId(parsed.BUILD_ID) };
}

export function readAuthSecret(): string {
  return AuthSecret.parse(process.env["BETTER_AUTH_SECRET"]);
}

const DemoPassword = z
  .string(
    `Demo data needs a demo password for the demo members' accounts. Set DEMO_PASSWORD (${String(MIN_PASSWORD_LENGTH)} to ${String(MAX_PASSWORD_LENGTH)} characters) in the app's environment and try again.`,
  )
  .min(MIN_PASSWORD_LENGTH, `DEMO_PASSWORD must be at least ${String(MIN_PASSWORD_LENGTH)} characters long, so demo data wasn't loaded.`)
  .max(MAX_PASSWORD_LENGTH, `DEMO_PASSWORD must be ${String(MAX_PASSWORD_LENGTH)} characters or fewer, so demo data wasn't loaded.`);

export function readDemoPassword(): { readonly ok: true; readonly password: string } | { readonly ok: false; readonly message: string } {
  const parsed = DemoPassword.safeParse(process.env["DEMO_PASSWORD"]);
  if (parsed.success) return { ok: true, password: parsed.data };
  return { ok: false, message: parsed.error.issues[0]?.message ?? "DEMO_PASSWORD isn't a usable password, so demo data wasn't loaded." };
}

const AppUrlSettings = z
  .object({
    BETTER_AUTH_URL: z
      .url({ protocol: /^https?$/, error: "BETTER_AUTH_URL must be the app's public address, starting with https:// (or http://), such as https://gym.example.com." })
      .optional(),
    VERCEL_BRANCH_URL: z.hostname("VERCEL_BRANCH_URL must be a host name, such as gym-git-main.vercel.app.").optional(),
    VERCEL_URL: z.hostname("VERCEL_URL must be a host name, such as gym-abc123.vercel.app.").optional(),
    NODE_ENV: z.string().optional(),
    PORT: z.string().regex(/^\d{1,5}$/, "PORT must be a port number.").optional(),
  })
  .transform((settings, context) => {
    if (settings.BETTER_AUTH_URL !== undefined) return new URL(settings.BETTER_AUTH_URL).origin;
    const vercelHost = settings.VERCEL_BRANCH_URL ?? settings.VERCEL_URL;
    if (vercelHost !== undefined) return `https://${vercelHost}`;
    if (settings.NODE_ENV !== "production") return `http://localhost:${settings.PORT ?? "3000"}`;
    context.addIssue({
      code: "custom",
      path: ["BETTER_AUTH_URL"],
      message: "Set BETTER_AUTH_URL to the app's public address, such as https://gym.example.com. Setup links and sign-in use it. Vercel deployments fall back to their own address, and `next dev` to http://localhost.",
    });
    return z.NEVER;
  });

function appUrlSettings() {
  return {
    BETTER_AUTH_URL: process.env["BETTER_AUTH_URL"],
    VERCEL_BRANCH_URL: process.env["VERCEL_BRANCH_URL"],
    VERCEL_URL: process.env["VERCEL_URL"],
    NODE_ENV: process.env["NODE_ENV"],
    PORT: process.env["PORT"],
  };
}

export function readAppUrl(): string {
  const parsed = AppUrlSettings.safeParse(appUrlSettings());
  if (!parsed.success) throw new Error(z.prettifyError(parsed.error));
  return parsed.data;
}

export function checkEnvAtStartup(): void {
  const problems = [
    StartupEnvSchema.safeParse({
      DATABASE_URL: process.env["DATABASE_URL"],
      BUILD_ID: process.env["BUILD_ID"],
      [STUDIO_TIME_ZONE_SETTING]: process.env[STUDIO_TIME_ZONE_SETTING],
      BETTER_AUTH_SECRET: process.env["BETTER_AUTH_SECRET"],
    }),
    AppUrlSettings.safeParse(appUrlSettings()),
  ].flatMap((parsed) => (parsed.success ? [] : [z.prettifyError(parsed.error)]));
  if (problems.length > 0) throw new Error(`The app can't start until its settings are fixed:\n${problems.join("\n")}`);
}
