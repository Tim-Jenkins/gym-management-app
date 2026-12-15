import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import { journeysFor, loadJourneys } from "../skills/verify-gym-app/scripts/coverage.mjs";
import { readHookInput, sessionRoot } from "./read-input.mjs";

const input = await readHookInput();
if (input.stop_hook_active === true) process.exit(0);
const root = sessionRoot(input);
const sharesParentTree = process.env.CLAUDE_PROJECT_DIR !== undefined && realpathSync(root) === realpathSync(process.env.CLAUDE_PROJECT_DIR);
if (input.hook_event_name === "SubagentStop" && sharesParentTree) process.exit(0);

function git(...args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  return result.status === 0 ? result.stdout : null;
}

const status = git("status", "--porcelain", "--untracked-files=all");
if (status === null) process.exit(0);
const uncommitted = status
  .split("\n")
  .filter(Boolean)
  .map((line) => line.slice(3).replace(/^.* -> /, ""))
  .filter((file) => /\.(ts|tsx|mjs|css|json)$/.test(file) && !file.startsWith(".verify/"));

if (uncommitted.length > 0) {
  const check = spawnSync("npm", ["run", "-s", "check"], { cwd: root, encoding: "utf8" });
  if (check.status !== 0) {
    const output = `${check.stdout}${check.stderr}`.trim().split("\n").slice(-40).join("\n");
    process.stderr.write(`You have uncommitted changes and \`npm run check\` fails. Fix it before finishing, or tell the operator exactly why you're stopping.\n\n${output}\n`);
    process.exit(2);
  }
}

const base = git("merge-base", "HEAD", "main")?.trim();
const committed = base ? (git("diff", "--name-only", base) ?? "").split("\n").filter(Boolean) : [];
const productChanges = [...new Set([...uncommitted, ...committed])].filter((file) => file.startsWith("src/"));
if (productChanges.length === 0) process.exit(0);

function changedAt(file) {
  let target = path.join(root, file);
  while (!existsSync(target)) target = path.dirname(target);
  return statSync(target).mtimeMs;
}
const lastChange = Math.max(...productChanges.map(changedAt));

const journeys = await loadJourneys(path.join(root, ".claude/skills/verify-gym-app/scripts/journeys"));
const { required, uncovered } = journeysFor(journeys, productChanges);

const latest = new Map();
const evidenceDir = path.join(root, ".verify", "evidence");
if (existsSync(evidenceDir)) {
  for (const dir of readdirSync(evidenceDir)) {
    const file = path.join(evidenceDir, dir, "result.json");
    if (!existsSync(file)) continue;
    const { journey, status: result } = JSON.parse(readFileSync(file, "utf8"));
    const at = statSync(file).mtimeMs;
    if ((latest.get(journey)?.at ?? -1) < at) latest.set(journey, { at, passed: result === "PASS" });
  }
}

const missing = required.filter((name) => {
  const run = latest.get(name);
  return !run || !run.passed || run.at < lastChange;
});
if (missing.length === 0) process.exit(0);

const why = uncovered.length > 0 ? `\nNo journey covers ${uncovered.join(", ")}, so every journey is required. If that is a user-facing feature, write its journey and list the path in its covers.` : "";
process.stderr.write(
  `src/ changed (${productChanges.join(", ")}) and these journeys have no passing run since: ${missing.join(", ")}. Prove it on the real app before finishing: \`npm run verify -- run ${missing.join(" ")}\`.${why}\n`,
);
process.exit(2);
