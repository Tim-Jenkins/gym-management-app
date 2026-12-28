import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { MIGRATIONS_DIR, createDatabase, freePort, startPostgres, stopPostgresWhenProcessExits } from "./database.mjs";
import { deploymentMigration } from "./migrate-deployment.mjs";

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "migrate-deployment.mjs");
const DEPLOYED = "postgres://app@deployed.example:5432/gym";
const POOLED = "postgres://app@pooled.example:5432/gym";

describe("deploymentMigration: which builds migrate", () => {
  it("skips a build outside Vercel, such as npm run build locally or in CI, even with DATABASE_URL set", () => {
    assert.equal(deploymentMigration({ DATABASE_URL: DEPLOYED }).action, "skip");
  });
  it("skips a local vercel build or vercel dev, whose development database it must not touch", () => {
    assert.equal(deploymentMigration({ VERCEL: "1", VERCEL_ENV: "development", DATABASE_URL: DEPLOYED }).action, "skip");
  });
  for (const environment of ["production", "preview"]) {
    it(`migrates a ${environment} build's database over the unpooled URL when it has one`, () => {
      assert.deepEqual(deploymentMigration({ VERCEL: "1", VERCEL_ENV: environment, DATABASE_URL: POOLED, DATABASE_URL_UNPOOLED: DEPLOYED }), { action: "migrate", environment, url: DEPLOYED });
    });
    it(`migrates a ${environment} build's database over DATABASE_URL when there is no unpooled URL`, () => {
      assert.deepEqual(deploymentMigration({ VERCEL: "1", VERCEL_ENV: environment, DATABASE_URL: POOLED, DATABASE_URL_UNPOOLED: "" }), { action: "migrate", environment, url: POOLED });
    });
  }
  it("fails a production build that has no database URL, so the previous deployment keeps serving", () => {
    const plan = deploymentMigration({ VERCEL: "1", VERCEL_ENV: "production" });
    assert.equal(plan.action, "fail");
    assert.match(plan.reason, /DATABASE_URL_UNPOOLED/);
  });
  it("skips a preview build that has no database of its own, and says previews need a Neon branch", () => {
    const plan = deploymentMigration({ VERCEL: "1", VERCEL_ENV: "preview" });
    assert.equal(plan.action, "skip");
    assert.match(plan.reason, /Neon/);
  });
});

function runScript(env) {
  const base = Object.fromEntries(Object.entries(process.env).filter(([key]) => !["VERCEL", "VERCEL_ENV", "DATABASE_URL", "DATABASE_URL_UNPOOLED"].includes(key)));
  return spawnSync(process.execPath, [SCRIPT], { env: { ...base, ...env }, encoding: "utf8" });
}

describe("migrate-deployment: the build step", () => {
  let dir;
  let server;
  before(async () => {
    dir = mkdtempSync(path.join(os.tmpdir(), "gym-migrate-deployment-"));
    stopPostgresWhenProcessExits(dir);
    server = await startPostgres({ dir, port: await freePort(), throwaway: true });
    await createDatabase(server.url("postgres"), "deployed");
  });
  after(async () => {
    await server?.stop();
    rmSync(dir, { recursive: true, force: true });
  });

  it("does not contact any database outside a Vercel build", () => {
    const result = runScript({ DATABASE_URL: "postgres://nobody@127.0.0.1:1/unreachable" });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /skipped: not a Vercel build/);
  });

  it("applies every pending migration on a Vercel build, names them, then finds nothing pending the next time", () => {
    const env = { VERCEL: "1", VERCEL_ENV: "preview", DATABASE_URL_UNPOOLED: server.url("deployed") };
    const first = runScript(env);
    assert.equal(first.status, 0, first.stderr);
    assert.match(first.stdout, /preview deployment: migrating the database at 127\.0\.0\.1/);
    const tags = JSON.parse(readFileSync(path.join(MIGRATIONS_DIR, "meta", "_journal.json"), "utf8")).entries.map((entry) => entry.tag);
    assert.ok(tags.length > 0);
    assert.ok(first.stdout.includes(`applied ${tags.join(", ")}; ${tags.length} applied in all`), first.stdout);
    const second = runScript(env);
    assert.equal(second.status, 0, second.stderr);
    assert.ok(second.stdout.includes(`no pending migrations; ${tags.length} applied`), second.stdout);
  });

  it("fails the build without printing the URL when the database URL is malformed", () => {
    const result = runScript({ VERCEL: "1", VERCEL_ENV: "production", DATABASE_URL_UNPOOLED: "not a url secret-password" });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /migration failed/);
    assert.doesNotMatch(result.stdout + result.stderr, /secret-password/);
  });

  it("fails the build when the database can't be migrated", () => {
    const result = runScript({ VERCEL: "1", VERCEL_ENV: "production", DATABASE_URL_UNPOOLED: "postgres://nobody@127.0.0.1:1/unreachable" });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /migration failed/);
    assert.match(result.stderr, /previous deployment keeps serving/);
  });
});
