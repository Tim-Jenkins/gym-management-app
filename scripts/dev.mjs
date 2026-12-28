import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createDatabase, freePort, migrate, startPostgres, stopPostgres, stopPostgresWhenProcessExits, withClient } from "./database.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATABASE = "gym";

async function localDatabase() {
  const dir = path.resolve(ROOT, process.env.DEV_DATA_DIR ?? ".data", "postgres");
  await stopPostgres(dir).catch(() => {});
  stopPostgresWhenProcessExits(dir);
  const server = await startPostgres({ dir, port: await freePort(), throwaway: false });
  const { rowCount } = await withClient(server.url("postgres"), (client) => client.query("select 1 from pg_database where datname = $1", [DATABASE]));
  if (rowCount === 0) await createDatabase(server.url("postgres"), DATABASE);
  process.stdout.write(`dev: local Postgres in ${dir} on port ${server.port}\n`);
  process.stdout.write(`dev: the staff portal needs a staff account. Create the first one with: DATABASE_URL=${server.url(DATABASE)} npm run create-first-staff -- --name "Your Name" --email you@example.com\n`);
  return { url: server.url(DATABASE), stop: server.stop };
}

const local = process.env.DATABASE_URL ? undefined : await localDatabase();
const url = process.env.DATABASE_URL ?? local.url;
await migrate(url);

const next = spawn("npx", ["next", "dev", ...process.argv.slice(2)], { cwd: ROOT, stdio: "inherit", env: { ...process.env, DATABASE_URL: url } });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => next.kill(signal));
next.on("exit", async (code) => {
  await local?.stop();
  process.exit(code ?? 0);
});
