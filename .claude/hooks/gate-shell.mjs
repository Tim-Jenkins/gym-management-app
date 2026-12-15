import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { isGate } from "./gates.mjs";
import { locate, readHookInput, sessionRoot } from "./read-input.mjs";
import { reconcile, snapshot, stateDir, writesGate } from "./shell-gates.mjs";

const input = await readHookInput();

if (input.hook_event_name === "PostToolUse" && input.tool_name !== "Bash") {
  const file = input.tool_input?.file_path;
  const location = file ? locate(file) : null;
  if (!location || !isGate(location.relative) || !existsSync(file)) process.exit(0);
  const dir = stateDir(location.root);
  if (!dir) process.exit(0);
  const store = path.join(dir, "approved-gates.json");
  const approved = existsSync(store) ? JSON.parse(readFileSync(store, "utf8")) : {};
  const digest = createHash("sha256").update(readFileSync(file).toString("base64")).digest("hex");
  approved[location.relative] = [...new Set([...(approved[location.relative] ?? []), digest])];
  mkdirSync(dir, { recursive: true });
  writeFileSync(store, JSON.stringify(approved));
  process.exit(0);
}

const root = sessionRoot(input);
const dir = stateDir(root);
if (!dir) process.exit(0);
const pending = path.join(dir, `shell-${input.tool_use_id ?? "unknown"}.json`);

const STALE_MS = 24 * 60 * 60 * 1000;

if (input.hook_event_name === "PreToolUse") {
  const asked = writesGate(input.tool_input?.command ?? "", root);
  mkdirSync(dir, { recursive: true });
  for (const name of readdirSync(dir)) {
    const file = path.join(dir, name);
    if (name.startsWith("shell-") && Date.now() - statSync(file).mtimeMs > STALE_MS) rmSync(file, { force: true });
  }
  writeFileSync(pending, JSON.stringify({ ...snapshot(root), asked }));
  if (!asked) process.exit(0);
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "ask",
        permissionDecisionReason:
          "This command looks like it changes one of the kitchen's gates (lint rules, configs, hooks, agents, the verify harness, CI, dependencies). Changing a gate can loosen a check, so the operator approves it. Say which gate changes and why.",
      },
    }),
  );
  process.exit(0);
}

if (!existsSync(pending)) process.exit(0);
const before = JSON.parse(readFileSync(pending, "utf8"));
rmSync(pending, { force: true });
const { reverted } = reconcile(root, before, before.asked === true, dir);
if (reverted.length === 0) process.exit(0);

process.stderr.write(
  `This command changed gate files without the operator's approval, so they were put back as they were: ${reverted.join(", ")}. Gates (lint rules, configs, hooks, agents, the verify harness, CI, dependencies) change only with approval: make the change with the Edit tool, which asks the operator, and say which gate changes and why.\n`,
);
process.exit(2);
