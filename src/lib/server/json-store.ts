import "server-only";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { z } from "zod";
import { createChangeQueue } from "./change-queue";
import { readEnv } from "./env";

export type Collection<T> = { readonly name: string; readonly schema: z.ZodType<T> };

export type Writer = {
  write<T>(collection: Collection<T>, items: readonly T[]): Promise<void>;
};

export type Store = {
  change<R>(apply: (writer: Writer) => Promise<R>): Promise<R>;
};

export function collection<T>(name: string, schema: z.ZodType<T>): Collection<T> {
  return { name, schema };
}

function storePath(name: string): string {
  return path.join(readEnv().dataDir, `${name}.json`);
}

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

export async function readCollection<T>({ name, schema }: Collection<T>): Promise<T[]> {
  try {
    const raw: unknown = JSON.parse(await readFile(storePath(name), "utf8"));
    return schema.array().parse(raw);
  } catch (error) {
    if (isMissingFile(error)) return [];
    throw error;
  }
}

async function writeCollection(name: string, items: readonly unknown[]): Promise<void> {
  const target = storePath(name);
  await mkdir(path.dirname(target), { recursive: true });
  const temp = `${target}.${crypto.randomUUID()}.tmp`;
  await writeFile(temp, JSON.stringify(items, null, 2), "utf8");
  await rename(temp, target);
}

export class WriteOutsideChangeError extends Error {
  constructor(name: string) {
    super(`Wrote to "${name}" after its change had finished. Write only with the writer a store's change() hands you, while that change is running.`);
  }
}

export function createStore(): Store {
  const oneChangeAtATime = createChangeQueue();
  return {
    change<R>(apply: (writer: Writer) => Promise<R>): Promise<R> {
      return oneChangeAtATime(async () => {
        let open = true;
        const writer: Writer = {
          async write({ name }, items) {
            if (!open) throw new WriteOutsideChangeError(name);
            await writeCollection(name, items);
          },
        };
        try {
          return await apply(writer);
        } finally {
          open = false;
        }
      });
    },
  };
}
