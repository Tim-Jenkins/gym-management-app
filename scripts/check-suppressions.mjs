import { execFileSync } from "node:child_process";

const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "src"], { encoding: "utf8" })
  .split("\n")
  .filter((file) => /\.(ts|tsx|mjs)$/.test(file));

const checks = [
  { pattern: /@ts-(ignore|nocheck|expect-error)/, why: "TypeScript suppressions are not allowed. Fix the type, or parse the value with zod at the boundary." },
  { pattern: /eslint-disable(?![\w-]*\s+[\w@/-]+.*\s--\s+\S)/, why: "A lint suppression must name its rule and give a reason: `// eslint-disable-next-line <rule> -- <reason>`." },
  { pattern: /eslint-disable[^\n]*kitchen\//, why: "kitchen/* rules are the kitchen's guardrails and cannot be suppressed inline. Change the code, or change the rule with the operator's approval." },
];

const { readFileSync } = await import("node:fs");
const problems = [];
for (const file of files) {
  readFileSync(file, "utf8")
    .split("\n")
    .forEach((line, index) => {
      for (const check of checks) {
        if (check.pattern.test(line)) problems.push(`${file}:${index + 1}  ${check.why}`);
      }
    });
}

if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`check-suppressions: ${files.length} files clean`);
