import "server-only";
import path from "node:path";
import { z } from "zod";

const EnvSchema = z.object({
  DATA_DIR: z.string().min(1).default(".data"),
  BUILD_ID: z.string().min(1).default("dev"),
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
