import "server-only";
import { z } from "zod";
import { STUDIO_TIME_ZONE_SETTING, StudioTimeZone } from "@/lib/studio-time";

const EnvSchema = z.object({
  DATABASE_URL: z.string("Set DATABASE_URL to a Postgres connection string. `npm run dev` starts a local database and sets it for you.").min(1),
  BUILD_ID: z.string().min(1).default("dev"),
});

const StartupEnvSchema = EnvSchema.extend({
  [STUDIO_TIME_ZONE_SETTING]: StudioTimeZone,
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

export function checkEnvAtStartup(): void {
  const parsed = StartupEnvSchema.safeParse({
    DATABASE_URL: process.env["DATABASE_URL"],
    BUILD_ID: process.env["BUILD_ID"],
    [STUDIO_TIME_ZONE_SETTING]: process.env[STUDIO_TIME_ZONE_SETTING],
  });
  if (!parsed.success) throw new Error(`The app can't start until its settings are fixed:\n${z.prettifyError(parsed.error)}`);
}
