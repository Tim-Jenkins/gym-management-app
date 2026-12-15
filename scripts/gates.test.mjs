import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { isGate } from "./gates.mjs";

describe("isGate", () => {
  for (const file of ["eslint-rules/plugin.mjs", "eslint.config.mjs", "scripts/gates.mjs", ".github/workflows/ci.yml", ".github/CODEOWNERS", ".claude/hooks/stop-gate.mjs", ".claude/settings.json", ".claude/skills/verify-gym-app/scripts/verify.mjs", "package-lock.json"]) {
    it(`treats ${file} as a gate`, () => assert.equal(isGate(file), true));
  }
  for (const file of ["src/features/members/model.ts", ".claude/skills/verify-gym-app/scripts/journeys/add-member.mjs", ".claude/skills/kitchen/SKILL.md", "CLAUDE.md"]) {
    it(`does not treat ${file} as a gate`, () => assert.equal(isGate(file), false));
  }
});

const envWithoutGit = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")));

describe("check-gates", () => {
  const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "check-gates.mjs");
  function repoWith(file) {
    const dir = mkdtempSync(path.join(os.tmpdir(), "check-gates-"));
    const git = (...args) => execFileSync("git", args, { cwd: dir, stdio: "pipe", env: envWithoutGit });
    git("init", "-q", "-b", "main");
    git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "base");
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    writeFileSync(path.join(dir, file), "x");
    git("add", ".");
    git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "change");
    return dir;
  }
  function run(dir, labels) {
    try {
      execFileSync("node", [script, "HEAD~1"], { cwd: dir, stdio: "pipe", env: { ...envWithoutGit, PR_LABELS: labels } });
      return 0;
    } catch (error) {
      return error.status;
    }
  }

  it("passes when only product code changes", () => assert.equal(run(repoWith("src/a.ts"), ""), 0));
  it("fails when a gate changes without approval", () => assert.equal(run(repoWith("eslint.config.mjs"), "feature"), 1));
  it("passes when the operator approved the gate change", () => assert.equal(run(repoWith("eslint.config.mjs"), "feature,gate-change"), 0));
});
