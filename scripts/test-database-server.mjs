import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createDatabase, freePort, migrate, startPostgres, stopPostgresWhenProcessExits } from "./database.mjs";

const TEMPLATE = "gym_test_template";

export default async function setup(project) {
  const dir = await mkdtemp(path.join(tmpdir(), "gym-test-postgres-"));
  stopPostgresWhenProcessExits(dir);
  const server = await startPostgres({ dir, port: await freePort(), throwaway: true });
  await createDatabase(server.url("postgres"), TEMPLATE);
  await migrate(server.url(TEMPLATE));
  project.provide("testDatabaseServer", { url: server.url("postgres"), template: TEMPLATE });
  return async () => {
    await server.stop();
    await rm(dir, { recursive: true, force: true });
  };
}
