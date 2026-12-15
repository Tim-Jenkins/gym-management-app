import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { writesGate } from "./shell-gates.mjs";

const ROOT = "/Users/me/repo";

describe("writesGate asks before", () => {
  const asks = [
    ["sed -i on a gate (what agents reach for)", "sed -i '' 's/a/b/' eslint.config.mjs"],
    ["redirect into a gate", "cat new.mjs > .claude/hooks/guard-bash.mjs"],
    ["append into a gate", "echo '{}' >> .claude/settings.json"],
    ["tee into a gate", "echo x | tee .githooks/pre-commit"],
    ["copy over a gate", "cp /tmp/x.mjs eslint-rules/plugin.mjs"],
    ["remove a gate", "rm .github/workflows/ci.yml"],
    ["python heredoc that patches a gate", "python3 - <<'EOF'\np='.claude/skills/verify-gym-app/scripts/verify.mjs'\nopen(p,'w').write('x')\nEOF"],
    ["node -e that writes a gate", "node -e \"require('fs').writeFileSync('tsconfig.json','{}')\""],
    ["absolute path to a gate", "sed -i '' 's/x/y/' /Users/me/repo/.claude/agents/verifier.md"],
    ["adding a dependency", "npm install left-pad"],
    ["removing a dependency", "npm uninstall zod"],
    ["after other commands", "npm run check && sed -i '' 's/a/b/' package.json"],
  ];
  for (const [name, command] of asks) it(name, () => assert.equal(writesGate(command, ROOT), true));
});

describe("writesGate lets through", () => {
  const allows = [
    ["reading a gate", "cat .claude/hooks/guard-bash.mjs"],
    ["sed -n on a gate", "sed -n '1,20p' eslint.config.mjs"],
    ["grep in gates", "grep -n cleanup .claude/skills/verify-gym-app/scripts/verify.mjs"],
    ["running gate tests", "node --test .claude/hooks/*.test.mjs"],
    ["copying a gate elsewhere", "cp eslint.config.mjs /tmp/eslint.config.mjs"],
    ["sed -i on product code", "sed -i '' 's/a/b/' src/features/members/model.ts"],
    ["python patching product code", "python3 - <<'EOF'\nopen('src/x.ts','w').write('x')\nEOF"],
    ["redirect to scratch", "git diff > /tmp/scratch/diff.txt 2>&1"],
    ["npm ci", "npm ci"],
    ["npm install with no packages", "npm install"],
    ["npm run check", "npm run check"],
    ["a gate's name in a commit message", "git commit -m 'Explain the change to eslint.config.mjs'"],
    ["node_modules package.json", "cat node_modules/next/package.json"],
  ];
  for (const [name, command] of allows) it(name, () => assert.equal(writesGate(command, ROOT), false));
});

const HOOK = path.join(path.dirname(fileURLToPath(import.meta.url)), "gate-shell.mjs");

describe("gate-shell hook on a real repo", () => {
  let repo;
  const gate = () => path.join(repo, "eslint.config.mjs");
  const git = (...args) => execFileSync("git", args, { cwd: repo, encoding: "utf8" });
  const hook = (payload) => spawnSync("node", [HOOK], { input: JSON.stringify({ cwd: repo, ...payload }), encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: repo } });
  let id = 0;
  const shell = (command, act) => {
    id += 1;
    const pre = hook({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_use_id: `t${id}`, tool_input: { command } });
    act();
    const post = hook({ hook_event_name: "PostToolUse", tool_name: "Bash", tool_use_id: `t${id}`, tool_input: { command } });
    return { asked: pre.stdout.includes('"ask"'), post };
  };

  before(() => {
    repo = mkdtempSync(path.join(os.tmpdir(), "gate-shell-"));
    git("init", "-q", "-b", "feature");
    git("config", "user.email", "test@example.com");
    git("config", "user.name", "test");
    writeFileSync(gate(), "export default [];\n");
    mkdirSync(path.join(repo, "src"));
    writeFileSync(path.join(repo, "src/a.ts"), "export const a = 1;\n");
    git("add", "-A");
    git("commit", "-q", "-m", "init");
  });
  after(() => rmSync(repo, { recursive: true, force: true }));

  it("puts back a gate changed by a command that didn't name it, and says why", () => {
    const { asked, post } = shell("node scripts/loosen.mjs", () => writeFileSync(gate(), "export default [{ rules: {} }];\n"));
    assert.equal(asked, false);
    assert.equal(post.status, 2);
    assert.match(post.stderr, /put back.*eslint\.config\.mjs.*Edit tool/s);
    assert.equal(readFileSync(gate(), "utf8"), "export default [];\n");
  });

  it("removes a new gate file created without approval", () => {
    const created = path.join(repo, ".githooks/pre-push");
    const { post } = shell("node scripts/setup.mjs", () => {
      mkdirSync(path.dirname(created), { recursive: true });
      writeFileSync(created, "exit 0\n");
    });
    assert.equal(post.status, 2);
    assert.equal(existsSync(created), false);
  });

  it("restores a gate deleted without approval", () => {
    const { post } = shell("node scripts/tidy.mjs", () => rmSync(gate()));
    assert.equal(post.status, 2);
    assert.equal(readFileSync(gate(), "utf8"), "export default [];\n");
  });

  it("keeps a change the operator approved, and keeps it on later commands", () => {
    const approvedContent = "export default [{ approved: true }];\n";
    const { asked, post } = shell("sed -i '' 's/x/y/' eslint.config.mjs", () => writeFileSync(gate(), approvedContent));
    assert.equal(asked, true);
    assert.equal(post.status, 0);
    const restored = shell("git stash", () => writeFileSync(gate(), "export default [];\n"));
    assert.equal(restored.post.status, 0, "restoring a gate to HEAD is always allowed");
    const reapplied = shell("git stash apply", () => writeFileSync(gate(), approvedContent));
    assert.equal(reapplied.post.status, 0, "re-applying an approved change is allowed");
    assert.equal(readFileSync(gate(), "utf8"), approvedContent);
    writeFileSync(gate(), "export default [];\n");
  });

  it("keeps a gate edit approved through the Edit tool", () => {
    const content = "export default [{ viaEdit: true }];\n";
    writeFileSync(gate(), content);
    hook({ hook_event_name: "PostToolUse", tool_name: "Edit", tool_input: { file_path: gate() } });
    writeFileSync(gate(), "export default [];\n");
    const { post } = shell("git stash apply", () => writeFileSync(gate(), content));
    assert.equal(post.status, 0);
    writeFileSync(gate(), "export default [];\n");
  });

  it("allows gate changes that come with a new HEAD (switch, commit, merge)", () => {
    const { post } = shell("git commit -am 'gate change'", () => {
      writeFileSync(gate(), "export default [{ committed: true }];\n");
      git("commit", "-q", "-am", "gate change");
    });
    assert.equal(post.status, 0);
  });

  it("leaves product code alone", () => {
    const { asked, post } = shell("sed -i '' 's/1/2/' src/a.ts", () => writeFileSync(path.join(repo, "src/a.ts"), "export const a = 2;\n"));
    assert.equal(asked, false);
    assert.equal(post.status, 0);
    assert.equal(readFileSync(path.join(repo, "src/a.ts"), "utf8"), "export const a = 2;\n");
  });
});
