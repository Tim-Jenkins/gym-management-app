import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { parseVerdicts } from "./check-verdict.mjs";

const SHA = "65111cb10675074403135348b6637d2f25163d90";
const envWithoutGit = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")));

function comment(body, author_association = "OWNER", updated_at = "2026-12-17T00:00:00Z") {
  return { body, author_association, updated_at };
}

describe("parseVerdicts", () => {
  it("reads the verifier's first line", () =>
    assert.deepEqual(parseVerdicts([comment(`VERDICT: PASS on ${SHA}\ngates: npm run check pass`)]), [{ verdict: "PASS", sha: SHA }]));

  it("ignores a verdict that isn't the comment's first line, such as a pasted status or prose about an old pass", () =>
    assert.deepEqual(
      parseVerdicts([
        comment(`CI says: no verifier verdict covers the head. VERDICT: PASS on ${SHA}`),
        comment(`Earlier it said VERDICT: PASS on ${SHA}, but that was before the fix.`),
      ]),
      [],
    ));

  it("ignores short SHAs and comments from outside the repo", () =>
    assert.deepEqual(parseVerdicts([comment("VERDICT: PASS on 65111cb"), comment(`VERDICT: PASS on ${SHA}`, "NONE")]), []));

  it("orders verdicts by when they were last edited", () =>
    assert.deepEqual(
      parseVerdicts([comment(`VERDICT: PASS on ${SHA}`, "OWNER", "2026-12-17T03:00:00Z"), comment(`VERDICT: ISSUES on ${SHA}`, "OWNER", "2026-12-17T02:00:00Z")]).map(
        ({ verdict }) => verdict,
      ),
      ["ISSUES", "PASS"],
    ));
});

describe("check-verdict on a real repository", () => {
  const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "check-verdict.mjs");

  function repo() {
    const dir = mkdtempSync(path.join(os.tmpdir(), "check-verdict-"));
    const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd: dir, encoding: "utf8", stdio: "pipe", env: envWithoutGit }).trim();
    const write = (file, content) => {
      mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      writeFileSync(path.join(dir, file), content);
    };
    const commit = (message) => {
      git("add", "-A");
      git("commit", "-q", "--allow-empty", "-m", message);
      return git("rev-parse", "HEAD");
    };
    git("init", "-q", "-b", "main");
    write("shared.md", "one\ntwo\nthree\n");
    write("main-only.md", "main\n");
    commit("base");
    git("switch", "-q", "-c", "pr");
    write("src/feature.ts", "feature\n");
    write("journey.mjs", "journey\n");
    write("shared.md", "one\ntwo PR\nthree\n");
    const verified = commit("pr work");
    return { dir, git, write, commit, verified, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
  }

  function check({ dir }, verified) {
    const comments = path.join(dir, ".comments.jsonl");
    writeFileSync(comments, `${JSON.stringify(comment(`VERDICT: PASS on ${verified}`))}\n`);
    try {
      execFileSync("node", [script, "main", "HEAD", comments], { cwd: dir, stdio: "pipe", env: envWithoutGit });
      return 0;
    } catch (error) {
      return error.status;
    }
  }

  function mergeMain(r, change) {
    r.git("switch", "-q", "main");
    change();
    r.commit("main moves");
    r.git("switch", "-q", "pr");
    try {
      r.git("merge", "-q", "--no-edit", "main");
    } catch {
      return false;
    }
    return true;
  }

  it("passes the head the verifier passed", () => {
    const r = repo();
    assert.equal(check(r, r.verified), 0);
    r.cleanup();
  });

  it("passes a clean update from main that touched none of the PR's files (#39, #40)", () => {
    const r = repo();
    assert.equal(mergeMain(r, () => r.write("main-only.md", "main moved\n")), true);
    assert.equal(check(r, r.verified), 0);
    r.cleanup();
  });

  it("fails an update from main that touched one of the PR's files (#37 at 65111cb)", () => {
    const r = repo();
    assert.equal(mergeMain(r, () => r.write("shared.md", "one\ntwo\nthree\nfour\n")), true);
    assert.equal(check(r, r.verified), 1);
    r.cleanup();
  });

  it("fails a builder commit after the pass that only adds a file", () => {
    const r = repo();
    r.write("src/extra.ts", "extra\n");
    r.commit("more work");
    assert.equal(check(r, r.verified), 1);
    r.cleanup();
  });

  it("fails a builder commit after the pass that deletes a file the PR added", () => {
    const r = repo();
    r.git("rm", "-q", "journey.mjs");
    r.commit("drop the journey");
    assert.equal(check(r, r.verified), 1);
    r.cleanup();
  });

  it("fails a builder commit after the pass that reverts a PR file to main's content", () => {
    const r = repo();
    r.write("shared.md", "one\ntwo\nthree\n");
    r.commit("revert shared");
    assert.equal(check(r, r.verified), 1);
    r.cleanup();
  });

  it("fails a merge from main whose conflict was resolved by taking main's side", () => {
    const r = repo();
    assert.equal(mergeMain(r, () => r.write("shared.md", "one\ntwo MAIN\nthree\n")), false);
    r.git("checkout", "--theirs", "shared.md");
    r.git("add", "shared.md");
    r.git("commit", "-q", "--no-edit");
    assert.equal(check(r, r.verified), 1);
    r.cleanup();
  });

  it("fails when no verdict covers the head (#17, #24, #26)", () => {
    const r = repo();
    const comments = path.join(r.dir, ".comments.jsonl");
    writeFileSync(comments, `${JSON.stringify(comment("LGTM"))}\n`);
    assert.throws(() => execFileSync("node", [script, "main", "HEAD", comments], { cwd: r.dir, stdio: "pipe", env: envWithoutGit }));
    r.cleanup();
  });
});
