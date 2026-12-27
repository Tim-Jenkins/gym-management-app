import "server-only";
import path from "node:path";
import { z } from "zod";
import { STUDIO_TIME_ZONE_SETTING, StudioTimeZone } from "@/lib/studio-time";

const EnvSchema = z.object({
  DATA_DIR: z.string().min(1).default(".data"),
  BUILD_ID: z.string().min(1).default("dev"),
});

const StartupEnvSchema = EnvSchema.extend({
  [STUDIO_TIME_ZONE_SETTING]: StudioTimeZone,
});

export type Env = {
  readonly dataDir: string;
  readonly buildId: string;
};

export function readEnv(): Env {
  const parsed = EnvSchema.parse({
    DATA_DIR: process.env["DATA_DIR"],
    BUILD_ID: process.env["BUILD_ID"],
  });
  return { dataDir: path.resolve(parsed.DATA_DIR), buildId: parsed.BUILD_ID };
}

export function checkEnvAtStartup(): void {
  const parsed = StartupEnvSchema.safeParse({
    DATA_DIR: process.env["DATA_DIR"],
    BUILD_ID: process.env["BUILD_ID"],
    [STUDIO_TIME_ZONE_SETTING]: process.env[STUDIO_TIME_ZONE_SETTING],
  });
  if (!parsed.success) throw new Error(`The app can't start until its settings are fixed:\n${z.prettifyError(parsed.error)}`);
}
