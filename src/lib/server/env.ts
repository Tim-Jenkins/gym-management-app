import "server-only";
import { z } from "zod";

const EnvSchema = z.object({
  DATABASE_URL: z.string("Set DATABASE_URL to a Postgres connection string. `npm run dev` starts a local database and sets it for you.").min(1),
  BUILD_ID: z.string().min(1).default("dev"),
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
