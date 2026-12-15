import { isGate } from "../../scripts/gates.mjs";
import { locate, readHookInput } from "./read-input.mjs";

const input = await readHookInput();
const file = input.tool_input?.file_path;
if (!file) process.exit(0);
const relative = locate(file)?.relative;
if (relative === undefined || !isGate(relative)) process.exit(0);

process.stdout.write(
  JSON.stringify({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "ask",
      permissionDecisionReason: `${relative} is one of the kitchen's gates (checks, configs, hooks, agents, the verify harness, CI, dependencies). Changing it can loosen a check, so the operator approves it. Say which gate changes and why. CI will also hold the PR until the operator adds the gate-change label.`,
    },
  }),
);
