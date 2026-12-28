import "server-only";
import { z } from "zod";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "@/lib/account-password";
import { STUDIO_TIME_ZONE_SETTING, StudioTimeZone } from "@/lib/studio-time";

const EnvSchema = z.object({
  DATABASE_URL: z.string("Set DATABASE_URL to a Postgres connection string. `npm run dev` starts a local database and sets it for you.").min(1),
  BUILD_ID: z.string().min(1).default("dev"),
});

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
  return { databaseUrl: parsed.DATABASE_URL, buildId: parsed.BUILD_ID };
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

export function checkEnvAtStartup(): void {
  const parsed = StartupEnvSchema.safeParse({
    DATABASE_URL: process.env["DATABASE_URL"],
    BUILD_ID: process.env["BUILD_ID"],
    [STUDIO_TIME_ZONE_SETTING]: process.env[STUDIO_TIME_ZONE_SETTING],
    BETTER_AUTH_SECRET: process.env["BETTER_AUTH_SECRET"],
  });
  if (!parsed.success) throw new Error(`The app can't start until its settings are fixed:\n${z.prettifyError(parsed.error)}`);
}
