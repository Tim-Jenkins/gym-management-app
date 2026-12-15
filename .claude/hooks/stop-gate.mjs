import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { projectDir, readHookInput } from "./read-input.mjs";

const input = await readHookInput();
if (input.stop_hook_active === true) process.exit(0);
const root = projectDir(input);

const status = spawnSync("git", ["status", "--porcelain", "--untracked-files=all"], { cwd: root, encoding: "utf8" });
if (status.status !== 0) process.exit(0);
const changed = status.stdout
  .split("\n")
  .filter(Boolean)
  .map((line) => line.slice(3).replace(/^.* -> /, ""))
  .filter((file) => /\.(ts|tsx|mjs|css|json)$/.test(file) && !file.startsWith(".verify/"));
if (changed.length === 0) process.exit(0);

const check = spawnSync("npm", ["run", "-s", "check"], { cwd: root, encoding: "utf8" });
if (check.status !== 0) {
  const output = `${check.stdout}${check.stderr}`.trim().split("\n").slice(-40).join("\n");
  process.stderr.write(`You have uncommitted changes and \`npm run check\` fails. Fix it before finishing, or tell the operator exactly why you're stopping.\n\n${output}\n`);
  process.exit(2);
}

const productChanges = changed.filter((file) => file.startsWith("src/") && existsSync(path.join(root, file)));
if (productChanges.length === 0) process.exit(0);
const lastChange = Math.max(...productChanges.map((file) => statSync(path.join(root, file)).mtimeMs));

const evidenceDir = path.join(root, ".verify", "evidence");
const lastPass = existsSync(evidenceDir)
  ? Math.max(
      0,
      ...readdirSync(evidenceDir)
        .map((dir) => path.join(evidenceDir, dir, "result.json"))
        .filter((file) => existsSync(file) && JSON.parse(readFileSync(file, "utf8")).status === "PASS")
        .map((file) => statSync(file).mtimeMs),
    )
  : 0;

if (lastPass < lastChange) {
  process.stderr.write(
    `src/ changed after the last passing verification run. Prove it on the real app before finishing: \`npm run verify -- run <journeys for the features you touched>\` (see .claude/skills/verify-gym-app/features/README.md). If the feature has no journey yet, write one.\n`,
  );
  process.exit(2);
}
