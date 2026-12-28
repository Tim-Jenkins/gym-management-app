import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { freePort, runningPostgresPid, startPostgres, stopPostgres, stopPostgresWhenProcessExits } from "./database.mjs";

const DATABASE_MODULE = new URL("./database.mjs", import.meta.url).href;

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function deadPid() {
  let pid = 99_999;
  while (isAlive(pid)) pid -= 1;
  return pid;
}

describe("database: stopping a Postgres data directory", () => {
  const dirs = [];
  after(async () => {
    for (const dir of dirs) {
      await stopPostgres(path.join(dir, "postgres"));
      rmSync(dir, { recursive: true, force: true });
    }
  });
  function tempDir() {
    const dir = mkdtempSync(path.join(os.tmpdir(), "gym-database-test-"));
    dirs.push(dir);
    return dir;
  }

  it("finds no server in a directory without postmaster.pid, and stopping it does nothing", async () => {
    const dir = tempDir();
    assert.equal(runningPostgresPid(dir), null);
    await stopPostgres(dir);
  });

  it("treats a postmaster.pid left by a dead server as not running, so cleanup after a crash or reboot doesn't fail", async () => {
    const dir = tempDir();
    writeFileSync(path.join(dir, "postmaster.pid"), `${deadPid()}\n${dir}\n`);
    assert.equal(runningPostgresPid(dir), null);
    await stopPostgres(dir);
  });

  it("never signals a live process that isn't this directory's Postgres, even when postmaster.pid names it", async () => {
    const dir = tempDir();
    writeFileSync(path.join(dir, "postmaster.pid"), `${process.pid}\n${dir}\n`);
    assert.equal(runningPostgresPid(dir), null);
    await stopPostgres(dir);
    assert.ok(isAlive(process.pid));
  });

  it("finds this directory's running Postgres and stops it", async () => {
    const dir = path.join(tempDir(), "postgres");
    stopPostgresWhenProcessExits(dir);
    await startPostgres({ dir, port: await freePort(), throwaway: true });
    const pid = runningPostgresPid(dir);
    assert.ok(pid !== null && isAlive(pid), "the started server is found by its data directory");
    await stopPostgres(dir);
    assert.equal(isAlive(pid), false);
    assert.equal(runningPostgresPid(dir), null);
  });

  it("stops a Postgres started by a process that then crashes, when it asked to be stopped at exit", async () => {
    const dir = path.join(tempDir(), "postgres");
    const pidFile = path.join(dir, "..", "started.pid");
    const crashing = `
      import { writeFileSync } from "node:fs";
      import { freePort, runningPostgresPid, startPostgres, stopPostgresWhenProcessExits } from ${JSON.stringify(DATABASE_MODULE)};
      stopPostgresWhenProcessExits(${JSON.stringify(dir)});
      await startPostgres({ dir: ${JSON.stringify(dir)}, port: await freePort(), throwaway: true });
      writeFileSync(${JSON.stringify(pidFile)}, String(runningPostgresPid(${JSON.stringify(dir)})));
      throw new Error("crash after Postgres started");
    `;
    const result = spawnSync(process.execPath, ["--input-type=module", "-e", crashing], { encoding: "utf8" });
    assert.notEqual(result.status, 0, "the child crashed");
    const pid = Number(readFileSync(pidFile, "utf8"));
    assert.ok(pid > 0, "the child started Postgres before crashing");
    const deadline = Date.now() + 10_000;
    while (isAlive(pid) && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(isAlive(pid), false, "Postgres stopped when its process exited");
  });

  for (const signal of ["SIGINT", "SIGTERM"]) {
    it(`stops that Postgres when its process is killed with ${signal}, and the process still dies of the signal`, async () => {
      const dir = path.join(tempDir(), "postgres");
      const pidFile = path.join(dir, "..", "started.pid");
      const waiting = `
        import { writeFileSync } from "node:fs";
        import { freePort, runningPostgresPid, startPostgres, stopPostgresWhenProcessExits } from ${JSON.stringify(DATABASE_MODULE)};
        stopPostgresWhenProcessExits(${JSON.stringify(dir)});
        await startPostgres({ dir: ${JSON.stringify(dir)}, port: await freePort(), throwaway: true });
        writeFileSync(${JSON.stringify(pidFile)}, String(runningPostgresPid(${JSON.stringify(dir)})));
        setInterval(() => {}, 1000);
      `;
      const child = spawn(process.execPath, ["--input-type=module", "-e", waiting], { stdio: "ignore" });
      const exited = new Promise((resolve) => child.on("exit", (code, killedBy) => resolve({ code, killedBy })));
      const deadline = Date.now() + 20_000;
      while (!existsSync(pidFile) && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 100));
      const pid = Number(readFileSync(pidFile, "utf8"));
      assert.ok(isAlive(pid), "the child's Postgres is running");
      child.kill(signal);
      assert.deepEqual(await exited, { code: null, killedBy: signal });
      while (isAlive(pid) && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 100));
      assert.equal(isAlive(pid), false, "Postgres stopped when its process was killed");
    });
  }
});
