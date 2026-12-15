import path from "node:path";
import { projectDir, readHookInput } from "./read-input.mjs";

const GATES = [
  /^eslint-rules\//,
  /^eslint\.config\.mjs$/,
  /^tsconfig\.json$/,
  /^scripts\/check-suppressions\.mjs$/,
  /^\.githooks\//,
  /^\.github\/workflows\//,
  /^\.claude\/hooks\//,
  /^\.claude\/settings\.json$/,
  /^package\.json$/,
];

const input = await readHookInput();
const file = input.tool_input?.file_path;
if (!file) process.exit(0);
const relative = path.relative(projectDir(input), file).split(path.sep).join("/");
if (!GATES.some((gate) => gate.test(relative))) process.exit(0);

process.stdout.write(
  JSON.stringify({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "ask",
      permissionDecisionReason: `${relative} is one of the kitchen's gates (lint rules, types, hooks, CI, scripts). Changing it can loosen a check, so the operator approves it. Say which gate changes and why.`,
    },
  }),
);
