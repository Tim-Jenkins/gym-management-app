import "server-only";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { z } from "zod";
import { readEnv } from "./env";

function storePath(name: string): string {
  return path.join(readEnv().dataDir, `${name}.json`);
}

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

export async function readCollection<T>(name: string, schema: z.ZodType<T>): Promise<T[]> {
  try {
    const raw: unknown = JSON.parse(await readFile(storePath(name), "utf8"));
    return schema.array().parse(raw);
  } catch (error) {
    if (isMissingFile(error)) return [];
    throw error;
  }
}

export async function writeCollection(name: string, items: readonly unknown[]): Promise<void> {
  const target = storePath(name);
  await mkdir(path.dirname(target), { recursive: true });
  const temp = `${target}.${crypto.randomUUID()}.tmp`;
  await writeFile(temp, JSON.stringify(items, null, 2), "utf8");
  await rename(temp, target);
}
