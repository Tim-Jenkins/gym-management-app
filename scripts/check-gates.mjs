import { execFileSync } from "node:child_process";
import { isGate } from "./gates.mjs";

const APPROVAL_LABEL = "gate-change";
const [base, head = "HEAD"] = process.argv.slice(2);
if (!base) {
  console.error("usage: node scripts/check-gates.mjs <base-ref> [head-ref]");
  process.exit(2);
}

const changed = execFileSync("git", ["diff", "--name-only", `${base}...${head}`], { encoding: "utf8" })
  .split("\n")
  .filter(Boolean);
const gates = changed.filter(isGate);
const labels = (process.env.PR_LABELS ?? "").split(",").map((label) => label.trim());

if (gates.length === 0) {
  console.log("check-gates: no gate files changed");
  process.exit(0);
}
if (labels.includes(APPROVAL_LABEL)) {
  console.log(`check-gates: gate files changed, approved with the '${APPROVAL_LABEL}' label:\n- ${gates.join("\n- ")}`);
  process.exit(0);
}
console.error(
  `check-gates: this PR changes the kitchen's gates (checks, configs, hooks, agents, the verify harness, CI, dependencies):\n- ${gates.join("\n- ")}\n\nGates change only with the operator's approval. Operator: review these files, then add the '${APPROVAL_LABEL}' label to approve. Agents: don't add the label yourself.`,
);
process.exit(1);
