import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import net from "node:net";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate as applyMigrations } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const MIGRATIONS_DIR = path.join(ROOT, "drizzle");
const MIGRATION_LOCK = 62_062_062;

async function binaries() {
  const fromHere = createRequire(import.meta.url);
  const fromWrapper = createRequire(fromHere.resolve("embedded-postgres"));
  const entry = fromWrapper.resolve(`@embedded-postgres/${process.platform}-${process.arch}`);
  return import(pathToFileURL(entry).href);
}

function serverOptions({ port, throwaway }) {
  const options = ["-p", String(port), "-c", "listen_addresses=127.0.0.1", "-c", "unix_socket_directories=", "-c", "max_connections=200"];
  if (throwaway) options.push("-c", "fsync=off", "-c", "synchronous_commit=off", "-c", "full_page_writes=off");
  return options.join(" ");
}

export function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

export function databaseUrl(port, database) {
  return `postgres://postgres@127.0.0.1:${port}/${database}`;
}

export async function startPostgres({ dir, port, throwaway }) {
  const { initdb, pg_ctl } = await binaries();
  if (!existsSync(path.join(dir, "PG_VERSION"))) {
    execFileSync(initdb, ["-D", dir, "-U", "postgres", "-A", "trust", "-E", "UTF8", "--no-locale", "--no-instructions"], { stdio: ["ignore", "ignore", "pipe"] });
  }
  execFileSync(pg_ctl, ["-D", dir, "-l", path.join(dir, "server.log"), "-o", serverOptions({ port, throwaway }), "-w", "-t", "60", "start"], { stdio: "ignore" });
  return { port, url: (database) => databaseUrl(port, database), stop: () => stopPostgres(dir) };
}

export function runningPostgresPid(dir) {
  const pidFile = path.join(dir, "postmaster.pid");
  if (!existsSync(pidFile)) return null;
  const pid = Number.parseInt(readFileSync(pidFile, "utf8"), 10);
  if (!Number.isInteger(pid) || pid <= 0) return null;
  const { stdout } = spawnSync("ps", ["-ww", "-p", String(pid), "-o", "command="], { encoding: "utf8" });
  return stdout.includes(`-D ${dir} `) ? pid : null;
}

export function stopPostgresWhenProcessExits(dir) {
  const stopNow = () => {
    const pid = runningPostgresPid(dir);
    if (pid !== null) process.kill(pid, "SIGQUIT");
  };
  process.on("exit", stopNow);
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    process.on(signal, function stopThenLetTheSignalThrough() {
      stopNow();
      process.off(signal, stopThenLetTheSignalThrough);
      if (process.listenerCount(signal) === 0) process.kill(process.pid, signal);
    });
  }
}

export async function stopPostgres(dir) {
  if (runningPostgresPid(dir) === null) return;
  const { pg_ctl } = await binaries();
  execFileSync(pg_ctl, ["-D", dir, "-m", "immediate", "-w", "-t", "30", "stop"], { stdio: "ignore" });
}

export async function withClient(url, use) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return await use(client);
  } finally {
    await client.end();
  }
}

export function createDatabase(serverUrl, name, template) {
  return withClient(serverUrl, (client) => client.query(`create database "${name}"${template ? ` template "${template}"` : ""}`));
}

async function appliedMigrationTimes(client) {
  const { rows } = await client.query("select to_regclass('drizzle.__drizzle_migrations') is not null as tracked");
  if (!rows[0].tracked) return new Set();
  const applied = await client.query("select created_at from drizzle.__drizzle_migrations");
  return new Set(applied.rows.map((row) => Number(row.created_at)));
}

export function migrate(url) {
  return withClient(url, async (client) => {
    await client.query("select pg_advisory_lock($1)", [MIGRATION_LOCK]);
    try {
      const before = await appliedMigrationTimes(client);
      await applyMigrations(drizzle({ client }), { migrationsFolder: MIGRATIONS_DIR });
      const after = await appliedMigrationTimes(client);
      const { entries } = JSON.parse(readFileSync(path.join(MIGRATIONS_DIR, "meta", "_journal.json"), "utf8"));
      const applied = entries.filter((entry) => after.has(entry.when) && !before.has(entry.when)).map((entry) => entry.tag);
      return { applied, total: after.size };
    } finally {
      await client.query("select pg_advisory_unlock($1)", [MIGRATION_LOCK]);
    }
  });
}

export function describeMigration({ applied, total }) {
  return applied.length > 0 ? `applied ${applied.join(", ")}; ${total} applied in all` : `no pending migrations; ${total} applied`;
}

export async function appTables(client) {
  const { rows } = await client.query("select tablename from pg_tables where schemaname = 'public' order by tablename");
  return rows.map((row) => row.tablename);
}

export async function emptyAllTables(url) {
  await withClient(url, async (client) => {
    const tables = await appTables(client);
    if (tables.length > 0) await client.query(`truncate ${tables.map((table) => `"${table}"`).join(", ")} restart identity cascade`);
  });
}
