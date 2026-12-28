#!/usr/bin/env node
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { constants } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createDatabase, emptyAllTables, freePort, migrate, runningPostgresPid, startPostgres, stopPostgres } from "../../../../scripts/database.mjs";
import { JOURNEYS_DIR, journeyNames, validateJourney } from "./coverage.mjs";

const SKILL_DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const ROOT = path.resolve(SKILL_DIR, "../../..");
const VERIFY_DIR = path.join(ROOT, ".verify");
const RUNS_DIR = path.join(VERIFY_DIR, "runs");
const EVIDENCE_DIR = path.join(VERIFY_DIR, "evidence");
const READ_COLLECTION = path.join(path.dirname(fileURLToPath(import.meta.url)), "read-collection.mjs");
const READY_TIMEOUT_MS = 120_000;
const STOP_TIMEOUT_MS = 10_000;

const USAGE = `usage: npm run verify -- <command>

  run <journey...|all>   launch, doctor, drive each journey, clean up (use this)
  list                   journeys you can drive
  launch                 start an isolated instance; prints its run id
  doctor [run-id]        is this instance worth driving?
  drive <journey|path.mjs> [run-id]   a path drives a scratch journey, e.g. .verify/scratch/x.mjs
  cleanup [run-id|all]   stop instances this tool started; evidence is kept. With no
                         run id: the latest, and any whose verify process has gone
  audit <base>           list journey assertions removed since <base> (for the verifier)

run gives every journey an empty gym; drive keeps whatever data the instance has.`;

function log(message) {
  process.stdout.write(`${message}\n`);
}

function fail(message) {
  process.stderr.write(`verify: ${message}\n`);
  process.exit(1);
}

function keepLaunchLog(file) {
  const dir = path.join(EVIDENCE_DIR, `${stamp()}-launch-failed`);
  if (!existsSync(file)) return "no log was written";
  mkdirSync(dir, { recursive: true });
  const kept = path.join(dir, path.basename(file));
  copyFileSync(file, kept);
  return `Log: ${path.relative(ROOT, kept)}`;
}

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

function instancePath(runId) {
  return path.join(RUNS_DIR, runId, "instance.json");
}

function readInstance(runId) {
  const id = runId ?? latestRunId();
  if (!id) fail("no running instance. Start one with `npm run verify -- launch`.");
  const file = instancePath(id);
  if (!existsSync(file)) fail(`no instance '${id}' under .verify/runs/.`);
  return JSON.parse(readFileSync(file, "utf8"));
}

function latestRunId() {
  if (!existsSync(RUNS_DIR)) return null;
  const ids = readdirSync(RUNS_DIR).filter((id) => existsSync(instancePath(id)));
  return ids.sort().at(-1) ?? null;
}

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function untouchTsconfig() {
  const file = path.join(ROOT, "tsconfig.json");
  const config = JSON.parse(readFileSync(file, "utf8"));
  const include = config.include.filter((entry) => !entry.includes(".verify/"));
  if (include.length === config.include.length) return;
  config.include = include;
  writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
}

async function health(instance) {
  const response = await fetch(`${instance.url}/api/health`, { signal: AbortSignal.timeout(5_000) });
  if (!response.ok) throw new Error(`health returned HTTP ${response.status}`);
  return response.json();
}

async function launch({ handOver }) {
  const runId = `${stamp()}-${process.pid}`;
  const runDir = path.join(RUNS_DIR, runId);
  const databaseDir = path.join(runDir, "postgres");
  mkdirSync(runDir, { recursive: true });
  const port = await freePort();
  const databasePort = await freePort();
  const instance = {
    runId,
    port,
    url: `http://127.0.0.1:${port}`,
    databaseDir,
    databaseUrl: undefined,
    buildId: `verify-${runId}`,
    log: path.join(runDir, "server.log"),
    ownerPid: process.pid,
    startedAt: new Date().toISOString(),
  };
  writeFileSync(instancePath(runId), JSON.stringify(instance, null, 2));
  ownedRuns.add(runId);
  try {
    const database = await startPostgres({ dir: databaseDir, port: databasePort, throwaway: true });
    await createDatabase(database.url("postgres"), "gym");
    instance.databaseUrl = database.url("gym");
    await migrate(instance.databaseUrl);
  } catch (error) {
    const kept = keepLaunchLog(path.join(databaseDir, "server.log"));
    await cleanup(runId);
    fail(`could not start this instance's Postgres (${error.message}). ${kept}`);
  }
  const child = spawn("npx", ["next", "dev", "--port", String(port), "--hostname", "127.0.0.1"], {
    cwd: ROOT,
    detached: true,
    stdio: ["ignore", openSync(instance.log, "a"), openSync(instance.log, "a")],
    env: {
      ...process.env,
      DATABASE_URL: instance.databaseUrl,
      BUILD_ID: instance.buildId,
      BETTER_AUTH_URL: instance.url,
      NEXT_DIST_DIR: path.relative(ROOT, path.join(runDir, "next")),
      NEXT_TELEMETRY_DISABLED: "1",
    },
  });
  instance.pid = child.pid;
  writeFileSync(instancePath(runId), JSON.stringify(instance, null, 2));

  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (!isAlive(child.pid)) fail(`server exited during startup. ${keepLaunchLog(instance.log)}`);
    try {
      const body = await health(instance);
      if (body.ok === true && body.buildId === instance.buildId) {
        const page = await fetch(`${instance.url}/members`, { signal: AbortSignal.timeout(60_000) });
        if (!page.ok) throw new Error(`/members returned HTTP ${page.status}`);
        untouchTsconfig();
        child.unref();
        if (handOver) {
          instance.ownerPid = null;
          writeFileSync(instancePath(runId), JSON.stringify(instance, null, 2));
          ownedRuns.delete(runId);
        }
        log(`launched ${runId} at ${instance.url} (database: ${instance.databaseUrl})`);
        return instance;
      }
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  const kept = keepLaunchLog(instance.log);
  await cleanup(runId);
  fail(`server not ready after ${READY_TIMEOUT_MS / 1000}s. ${kept}`);
}

async function doctor(runId) {
  const instance = readInstance(runId);
  const problems = [];
  if (!isAlive(instance.pid)) problems.push(`process ${instance.pid} is not running`);
  try {
    const body = await health(instance);
    if (body.ok !== true) problems.push(`health check did not report ok (database: ${body.database})`);
    if (body.buildId !== instance.buildId) problems.push(`port ${instance.port} is serving build ${body.buildId}, not ${instance.buildId}`);
  } catch (error) {
    problems.push(`health check failed: ${error.message}`);
  }
  if (problems.length > 0) {
    log(`doctor ${instance.runId}: UNHEALTHY\n- ${problems.join("\n- ")}\nlog: ${instance.log}`);
    return false;
  }
  log(`doctor ${instance.runId}: healthy`);
  return true;
}

async function loadJourney(name) {
  const file = name.endsWith(".mjs") ? path.resolve(name) : path.join(JOURNEYS_DIR, `${name}.mjs`);
  if (!existsSync(file)) fail(`unknown journey '${name}'. Known: ${journeyNames().join(", ")}`);
  const journey = (await import(pathToFileURL(file).href)).default;
  if (name.endsWith(".mjs")) return journey;
  try {
    return validateJourney(name, journey);
  } catch (error) {
    fail(error.message);
  }
}

async function openBrowser() {
  let chromium;
  try {
    ({ chromium } = await import("playwright"));
  } catch {
    fail("playwright is not installed. Run `npm install`.");
  }
  try {
    return await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false });
  } catch (error) {
    fail(`could not start Chromium (${error.message.split("\n")[0]}). Run \`npx playwright install chromium\`, or set CHROME_PATH.`);
  }
}

async function drive(name, runId) {
  const instance = readInstance(runId);
  const journey = await loadJourney(name);
  const label = path.basename(name, ".mjs");
  const evidenceDir = path.join(EVIDENCE_DIR, `${stamp()}-${label}`);
  mkdirSync(evidenceDir, { recursive: true });
  const browser = await openBrowser();
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const consoleErrors = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => consoleErrors.push(error.message));

  const steps = [];
  let count = 0;
  const evidence = {
    async step(label) {
      count += 1;
      const file = `${String(count).padStart(2, "0")}-${label.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.png`;
      await page.screenshot({ path: path.join(evidenceDir, file), fullPage: true, caret: "initial" });
      steps.push({ label, screenshot: file });
    },
    readData(collection) {
      return JSON.parse(execFileSync(process.execPath, [READ_COLLECTION, instance.databaseUrl, collection], { encoding: "utf8" }));
    },
    note(label, value) {
      steps.push({ label, value });
    },
  };

  let status = "PASS";
  let error;
  try {
    await journey.run({ page, baseUrl: instance.url, databaseUrl: instance.databaseUrl, evidence });
    if (consoleErrors.length > 0) throw new Error(`browser console errors: ${consoleErrors.join(" | ")}`);
  } catch (caught) {
    status = "FAIL";
    error = caught instanceof Error ? caught.message : String(caught);
    await evidence.step("failure").catch(() => {});
  } finally {
    await browser.close();
  }
  const result = { journey: name, status, error, runId: instance.runId, url: instance.url, steps, consoleErrors, finishedAt: new Date().toISOString() };
  writeFileSync(path.join(evidenceDir, "result.json"), JSON.stringify(result, null, 2));
  log(`${status} ${name}${error ? `: ${error}` : ""}\n  evidence: ${path.relative(ROOT, evidenceDir)}`);
  return status === "PASS";
}

function signalGroup(pid, signal) {
  try {
    process.kill(-pid, signal);
    return true;
  } catch {
    return false;
  }
}

function isRunServerGroup({ pid, port }) {
  if (!pid) return false;
  const { stdout } = spawnSync("ps", ["-ww", "-Ao", "pgid=,command="], { encoding: "utf8" });
  return stdout.split("\n").some((line) => {
    const [group, ...command] = line.trim().split(/\s+/);
    return Number(group) === pid && `${command.join(" ")} `.includes(`next dev --port ${port} `);
  });
}

async function stopGroup(pid) {
  if (!signalGroup(pid, "SIGTERM")) {
    if (isAlive(pid)) process.kill(pid, "SIGTERM");
    return;
  }
  const deadline = Date.now() + STOP_TIMEOUT_MS;
  while (signalGroup(pid, 0) && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 100));
  if (signalGroup(pid, 0)) signalGroup(pid, "SIGKILL");
  while (signalGroup(pid, 0)) await new Promise((resolve) => setTimeout(resolve, 100));
}

function orphanedRunIds() {
  if (!existsSync(RUNS_DIR)) return [];
  return readdirSync(RUNS_DIR).filter((id) => {
    if (!existsSync(instancePath(id))) return false;
    const { ownerPid } = JSON.parse(readFileSync(instancePath(id), "utf8"));
    return typeof ownerPid === "number" && !isAlive(ownerPid);
  });
}

function runsToClean(target) {
  if (target === "all") return existsSync(RUNS_DIR) ? readdirSync(RUNS_DIR) : [];
  if (target) return [target];
  return [...new Set([latestRunId(), ...orphanedRunIds()].filter(Boolean))];
}

const ownedRuns = new Set();

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function stopOwnedRunsNow() {
  for (const id of ownedRuns) {
    if (!existsSync(instancePath(id))) continue;
    const instance = JSON.parse(readFileSync(instancePath(id), "utf8"));
    const { databaseDir } = instance;
    if (isRunServerGroup(instance)) signalGroup(instance.pid, "SIGKILL");
    const postgresPid = runningPostgresPid(databaseDir);
    if (postgresPid !== null) process.kill(postgresPid, "SIGQUIT");
    const deadline = Date.now() + STOP_TIMEOUT_MS;
    while (postgresPid !== null && isAlive(postgresPid) && Date.now() < deadline) sleepSync(50);
    rmSync(path.join(RUNS_DIR, id), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    process.stderr.write(`verify: stopped ${id}\n`);
  }
  untouchTsconfig();
}

process.on("exit", stopOwnedRunsNow);
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => process.exit(128 + constants.signals[signal]));

async function cleanup(target) {
  for (const id of runsToClean(target)) {
    const file = instancePath(id);
    if (existsSync(file)) {
      const instance = JSON.parse(readFileSync(file, "utf8"));
      const { databaseDir } = instance;
      if (isRunServerGroup(instance)) await stopGroup(instance.pid);
      if (databaseDir) await stopPostgres(databaseDir);
    }
    rmSync(path.join(RUNS_DIR, id), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    ownedRuns.delete(id);
    log(`cleaned up ${id}`);
  }
  untouchTsconfig();
}

const EVIDENCE_KEPT_PER_JOURNEY = 5;

function pruneEvidence() {
  if (!existsSync(EVIDENCE_DIR)) return;
  const byJourney = new Map();
  for (const dir of readdirSync(EVIDENCE_DIR).sort().reverse()) {
    const journey = dir.replace(/^\d{4}-\d{2}-\d{2}T[\d-]+Z-/, "");
    const kept = byJourney.get(journey) ?? 0;
    if (kept < EVIDENCE_KEPT_PER_JOURNEY) byJourney.set(journey, kept + 1);
    else rmSync(path.join(EVIDENCE_DIR, dir), { recursive: true, force: true });
  }
}

function resetData(instance) {
  return emptyAllTables(instance.databaseUrl);
}

const ASSERTION = /\b(expect|waitFor|waitForURL|throw|toBe|toEqual)\b/;

function audit(base) {
  if (!base) fail("name the base commit, e.g. `npm run verify -- audit main`.");
  const journeysPath = path.relative(ROOT, JOURNEYS_DIR);
  const diff = spawnSync("git", ["diff", "--unified=0", base, "--", journeysPath], { cwd: ROOT, encoding: "utf8" });
  if (diff.status !== 0) fail(`git diff failed: ${diff.stderr.trim()}`);
  const findings = [];
  const files = diff.stdout.split(/^diff --git /m).slice(1);
  for (const chunk of files) {
    const file = /^a\/(\S+)/.exec(chunk)?.[1] ?? "?";
    if (/^deleted file mode/m.test(chunk)) {
      findings.push(`${file}: journey deleted`);
      continue;
    }
    const lines = chunk.split("\n");
    const added = new Set(lines.filter((l) => l.startsWith("+") && !l.startsWith("+++")).map((l) => l.slice(1).trim()));
    for (const line of lines) {
      if (!line.startsWith("-") || line.startsWith("---")) continue;
      const text = line.slice(1).trim();
      if ((ASSERTION.test(text) || /^covers:/.test(text)) && !added.has(text)) findings.push(`${file}: removed or changed: ${text}`);
    }
  }
  if (findings.length === 0) {
    log(`audit: no journey assertions removed since ${base}`);
    return true;
  }
  log(`audit: ${findings.length} journey assertion(s) removed or changed since ${base}. Each one needs a reason in the intent, or it is a weakened journey:\n- ${findings.join("\n- ")}`);
  return false;
}

async function run(names) {
  const selected = names.length === 0 || names.includes("all") ? journeyNames() : names;
  for (const name of selected) await loadJourney(name);
  const instance = await launch({ handOver: false });
  const results = [];
  try {
    const healthy = await doctor(instance.runId);
    if (!healthy) log("instance unhealthy before driving; see the log above.");
    for (const name of healthy ? selected : []) {
      await resetData(instance);
      const passed = await drive(name, instance.runId);
      results.push({ name, passed });
      if (!passed && !(await doctor(instance.runId))) {
        log("instance went unhealthy; stopping.");
        break;
      }
    }
  } finally {
    await cleanup(instance.runId);
    pruneEvidence();
  }
  return finish(selected, results);
}

function finish(selected, results) {
  const failed = results.filter((r) => !r.passed).map((r) => r.name);
  const skipped = selected.filter((name) => !results.some((r) => r.name === name));
  log(`\n${results.length - failed.length}/${selected.length} journeys passed${failed.length ? `; failed: ${failed.join(", ")}` : ""}${skipped.length ? `; not run: ${skipped.join(", ")}` : ""}`);
  log(`evidence: ${path.relative(ROOT, EVIDENCE_DIR)}/`);
  process.exit(failed.length === 0 && skipped.length === 0 ? 0 : 1);
}

async function list() {
  for (const name of journeyNames()) {
    const journey = await loadJourney(name);
    log(`${name.padEnd(18)} ${journey.description}`);
  }
}

const [command, ...args] = process.argv.slice(2);
switch (command) {
  case "run":
    await run(args);
    break;
  case "list":
    await list();
    break;
  case "launch":
    await launch({ handOver: true });
    break;
  case "doctor":
    process.exit((await doctor(args[0])) ? 0 : 1);
    break;
  case "drive":
    if (!args[0]) fail("name a journey. See `npm run verify -- list`.");
    process.exit((await drive(args[0], args[1])) ? 0 : 1);
    break;
  case "audit":
    process.exit(audit(args[0]) ? 0 : 1);
    break;
  case "cleanup":
    await cleanup(args[0]);
    break;
  default:
    log(USAGE);
    process.exit(command ? 1 : 0);
}
