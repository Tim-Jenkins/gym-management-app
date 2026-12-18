import "server-only";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { z } from "zod";
import { type ChangeQueue, createChangeQueue } from "./change-queue";
import { readEnv } from "./env";

export type Collection<T> = { readonly name: string; readonly schema: z.ZodType<T> };

export type Reader = {
  read<T>(collection: Collection<T>): Promise<T[]>;
};

export type Writer = Reader & {
  write<T>(collection: Collection<T>, items: readonly T[]): Promise<void>;
};

export type Store = Reader & {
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

async function readCollection<T>({ name, schema }: Collection<T>): Promise<T[]> {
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

export class WriteWithoutReadError extends Error {
  constructor(name: string) {
    super(`Wrote to "${name}" without reading it in the same change. Read it with writer.read(...) inside change(), and build the new items from that read, so no write is based on stale data.`);
  }
}

export class ForeignCollectionError extends Error {
  constructor(name: string) {
    super(`This store doesn't own "${name}". Pass the collection to createStore([...]) in the repository that owns it, and change it through that store.`);
  }
}

const queues = new Map<string, ChangeQueue>();

function queueFor(name: string): ChangeQueue {
  const existing = queues.get(name);
  if (existing !== undefined) return existing;
  const created = createChangeQueue();
  queues.set(name, created);
  return created;
}

function oneChangeAtATime<R>(names: readonly string[], change: () => Promise<R>): Promise<R> {
  return [...names].sort().reduceRight<() => Promise<R>>((inner, name) => () => queueFor(name)(inner), change)();
}

export function createStore(collections: readonly Collection<unknown>[]): Store {
  const owned = new Set(collections.map(({ name }) => name));
  return {
    read: readCollection,
    change<R>(apply: (writer: Writer) => Promise<R>): Promise<R> {
      return oneChangeAtATime([...owned], async () => {
        let open = true;
        const readInThisChange = new Set<string>();
        const writer: Writer = {
          async read(target) {
            if (owned.has(target.name)) readInThisChange.add(target.name);
            return readCollection(target);
          },
          async write({ name }, items) {
            if (!open) throw new WriteOutsideChangeError(name);
            if (!owned.has(name)) throw new ForeignCollectionError(name);
            if (!readInThisChange.has(name)) throw new WriteWithoutReadError(name);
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
