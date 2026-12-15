import { spawnSync } from "node:child_process";
import path from "node:path";
import { findViolation } from "./bash-rules.mjs";
import { readHookInput } from "./read-input.mjs";

const input = await readHookInput();
const command = input.tool_input?.command ?? "";
const cwd = input.cwd ?? process.cwd();

function currentBranch(cdTarget, gitDir) {
  const dir = path.resolve(cwd, cdTarget ?? ".", gitDir ?? ".");
  const result = spawnSync("git", ["branch", "--show-current"], { cwd: dir, encoding: "utf8" });
  return result.status === 0 ? result.stdout.trim() || null : null;
}

const reason = findViolation(command, currentBranch);
if (reason === null) process.exit(0);

process.stdout.write(
  JSON.stringify({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: reason,
    },
  }),
);
