import "server-only";
import { Socket } from "node:net";
import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { z } from "zod";
import { readEnv } from "./env";

export type Database = NodePgDatabase;
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
export type Queryable = Database | Transaction;

export const DATABASE_CONNECTION_TIMEOUT_MS = 5_000;
export const DATABASE_STALL_TIMEOUT_MS = 15_000;

const OPEN_DATABASE = Symbol.for("gym-management-app.open-database");

const OpenDatabase = z.object({ url: z.string(), pool: z.instanceof(Pool) });
type OpenDatabase = z.infer<typeof OpenDatabase>;

function openDatabase(): OpenDatabase | undefined {
  const open = OpenDatabase.safeParse(Reflect.get(globalThis, OPEN_DATABASE));
  return open.success ? open.data : undefined;
}

function socketDroppedWhenStalled(): Socket {
  const socket = new Socket();
  socket.setTimeout(DATABASE_STALL_TIMEOUT_MS, () => {
    console.error(`A database connection sent and received nothing for ${String(DATABASE_STALL_TIMEOUT_MS)} ms; dropping it so its query fails and the pool opens a new one.`);
    socket.destroy();
  });
  return socket;
}

function openPool(): Pool {
  const { databaseUrl } = readEnv();
  const open = openDatabase();
  if (open !== undefined && open.url === databaseUrl) return open.pool;
  if (open !== undefined) void open.pool.end();
  const pool = new Pool({ connectionString: databaseUrl, connectionTimeoutMillis: DATABASE_CONNECTION_TIMEOUT_MS, stream: socketDroppedWhenStalled });
  pool.on("connect", (client) => {
    client.on("error", (error) => {
      console.error("A database connection failed; its queries fail and the pool drops it.", error);
    });
  });
  pool.on("error", (error) => {
    console.error("An idle database connection failed; the pool will open a new one.", error);
  });
  Reflect.set(globalThis, OPEN_DATABASE, { url: databaseUrl, pool });
  return pool;
}

export function database(): Database {
  return drizzle({ client: openPool() });
}

export async function inDatabaseTransaction<R>(run: (tx: Transaction) => Promise<R>): Promise<R> {
  const client = await openPool().connect();
  try {
    return await drizzle({ client }).transaction(run);
  } finally {
    client.release();
  }
}

export async function closeDatabase(): Promise<void> {
  const open = openDatabase();
  Reflect.deleteProperty(globalThis, OPEN_DATABASE);
  if (open !== undefined) await open.pool.end();
}

export async function databaseIsReachable(): Promise<boolean> {
  try {
    await database().execute(sql`select 1`);
    return true;
  } catch {
    return false;
  }
}
