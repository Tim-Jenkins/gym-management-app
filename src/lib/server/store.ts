import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { asc, eq, getTableName, inArray, sql } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { z } from "zod";
import { database, type Database, inDatabaseTransaction, type Queryable, type Transaction } from "./database";

type StoredTable = PgTable & { readonly id: PgColumn; readonly seq: PgColumn };

export type Collection<T> = {
  readonly name: string;
  select(db: Queryable): Promise<T[]>;
  insert(db: Queryable, items: readonly T[]): Promise<void>;
  update(db: Queryable, item: T): Promise<void>;
  remove(db: Queryable, ids: readonly string[]): Promise<void>;
  idOf(item: T): string;
  fingerprint(item: T): string;
};

export function collection<TTable extends StoredTable, T extends { readonly id: string }>(
  table: TTable,
  schema: z.ZodType<T>,
  mapping: { readonly toRow: (item: T) => TTable["$inferInsert"]; readonly fromRow: (row: TTable["$inferSelect"]) => unknown },
): Collection<T> {
  return {
    name: getTableName(table),
    async select(db) {
      const rows: TTable["$inferSelect"][] = await db.select().from<PgTable>(table).orderBy(asc(table.seq));
      return rows.map((row) => schema.parse(mapping.fromRow(row)));
    },
    async insert(db, items) {
      if (items.length === 0) return;
      await db.insert(table).values(items.map(mapping.toRow));
    },
    async update(db, item) {
      await db.update(table).set(mapping.toRow(item)).where(eq(table.id, item.id));
    },
    async remove(db, ids) {
      if (ids.length === 0) return;
      await db.delete(table).where(inArray(table.id, [...ids]));
    },
    idOf: (item) => item.id,
    fingerprint: (item) => JSON.stringify(mapping.toRow(item)),
  };
}

type Reader = {
  read<T>(collection: Collection<T>): Promise<T[]>;
};

export type Writer = Reader & {
  write<T>(collection: Collection<T>, items: readonly T[]): Promise<void>;
};

export type Store = Reader & {
  change<R>(apply: (writer: Writer) => Promise<R>): Promise<R>;
};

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

const runningTransaction = new AsyncLocalStorage<Transaction>();

function inTransaction<R>(run: (tx: Transaction) => Promise<R>): Promise<R> {
  const running = runningTransaction.getStore();
  if (running !== undefined) return run(running);
  return inDatabaseTransaction((tx) => runningTransaction.run(tx, () => run(tx)));
}

export function databaseJoiningChanges(): Database {
  const db = database();
  return new Proxy(db, {
    get(target, key) {
      if (key === "transaction") return inTransaction;
      const owner = runningTransaction.getStore() ?? target;
      const value: unknown = Reflect.get(owner, key);
      if (typeof value !== "function") return value;
      return (...args: unknown[]): unknown => Reflect.apply(value, owner, args);
    },
  });
}

async function lockForChange(tx: Transaction, tables: readonly string[]): Promise<void> {
  if (tables.length === 0) return;
  const names = sql.join(
    [...tables].sort().map((table) => sql.identifier(table)),
    sql`, `,
  );
  await tx.execute(sql`lock table ${names} in share row exclusive mode`);
}

export function changeTogether<R>(tables: readonly PgTable[], apply: () => Promise<R>): Promise<R> {
  return inTransaction(async (tx) => {
    await lockForChange(
      tx,
      tables.map((table) => getTableName(table)),
    );
    return apply();
  });
}

export function createStore(collections: readonly Collection<unknown>[]): Store {
  const owned = new Set(collections.map(({ name }) => name));
  return {
    read: (target) => target.select(runningTransaction.getStore() ?? database()),
    change<R>(apply: (writer: Writer) => Promise<R>): Promise<R> {
      return inTransaction(async (tx) => {
        await lockForChange(tx, [...owned]);
        let open = true;
        const readInThisChange = new Map<string, Map<string, string>>();
        const remember = <T>(target: Collection<T>, items: readonly T[]) => {
          readInThisChange.set(target.name, new Map(items.map((item) => [target.idOf(item), target.fingerprint(item)])));
        };
        const writer: Writer = {
          async read(target) {
            const items = await target.select(tx);
            if (owned.has(target.name)) remember(target, items);
            return items;
          },
          async write(target, items) {
            if (!open) throw new WriteOutsideChangeError(target.name);
            if (!owned.has(target.name)) throw new ForeignCollectionError(target.name);
            const known = readInThisChange.get(target.name);
            if (known === undefined) throw new WriteWithoutReadError(target.name);
            const kept = new Set(items.map((item) => target.idOf(item)));
            await target.remove(
              tx,
              [...known.keys()].filter((id) => !kept.has(id)),
            );
            await target.insert(
              tx,
              items.filter((item) => !known.has(target.idOf(item))),
            );
            for (const item of items) {
              const before = known.get(target.idOf(item));
              if (before !== undefined && before !== target.fingerprint(item)) await target.update(tx, item);
            }
            remember(target, items);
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
