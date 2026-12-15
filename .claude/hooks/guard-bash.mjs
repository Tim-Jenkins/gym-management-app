import { readHookInput } from "./read-input.mjs";

const RULES = [
  { pattern: /--no-verify\b|\bgit\s+commit\b[^\n]*\s-n\b/, reason: "Skipping git hooks skips the kitchen's checks. Fix what the hook reports instead." },
  { pattern: /\bgit\s+push\b[^\n]*(--force(?!-with-lease)|\s-f\b)/, reason: "Use --force-with-lease, and only on your own branch." },
  { pattern: /\bgit\s+push\b[^\n]*\b(origin\s+)?(main|master)\b(?![\w/-])/, reason: "Don't push to main. Open a PR from a branch; main only changes through reviewed, verified PRs." },
  { pattern: /\bgit\s+config\b[^\n]*core\.hooksPath/, reason: "core.hooksPath points at .githooks; changing it disables the kitchen's checks." },
  { pattern: /\bgit\s+(reset\s+--hard|clean\s+-[a-z]*f)/, reason: "This throws away work that may not be yours. Ask the operator first." },
];

const input = await readHookInput();
const command = input.tool_input?.command ?? "";
const hit = RULES.find((rule) => rule.pattern.test(command));
if (!hit) process.exit(0);

process.stdout.write(
  JSON.stringify({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: hit.reason,
    },
  }),
);
