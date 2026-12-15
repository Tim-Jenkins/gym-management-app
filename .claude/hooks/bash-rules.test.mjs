import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findViolation } from "./bash-rules.mjs";

const on = (branch) => () => branch;

const allowed = [
  ["read-only hooksPath query (blocked by the old guard)", "git config core.hooksPath", "main"],
  ["read with --get", "git config --get core.hooksPath", "main"],
  ["push a branch, then a PR against main (blocked by the old guard)", "git push -q -u origin fix-long-member-name && gh pr create --base main --head fix-long-member-name", "fix-long-member-name"],
  ["push a named branch from main", "git push -u origin feature", "main"],
  ["push HEAD from a branch", "git push -u origin HEAD", "feature"],
  ["plain push from a branch", "git push", "feature"],
  ["push HEAD to an explicit branch from detached HEAD", "git push -q origin HEAD:members-count", null],
  ["force-with-lease on own branch", "git push --force-with-lease origin feature", "feature"],
  ["main inside a quoted commit message", 'git commit -m "fix main; git push origin main"', "feature"],
  ["main inside a heredoc body", "gh pr create --body-file - <<'EOF'\ngit push origin main\nEOF", "feature"],
  ["commit -am", 'git commit -am "message"', "feature"],
  ["--force-with-lease is not --force", "git push --force-with-lease", "feature"],
  ["reset without --hard", "git reset HEAD~1", "feature"],
  ["2>&1 redirect", "git push origin feature 2>&1 | tail -3", "feature"],
];

const denied = [
  ["push to main", "git push origin main", "feature", /push to main/],
  ["push HEAD to main", "git push origin HEAD:main", "feature", /push to main/],
  ["push to refs/heads/main", "git push origin feature:refs/heads/main", "feature", /push to main/],
  ["push to master", "git push origin master", "feature", /push to main/],
  ["plain push while on main", "git push", "main", /push to main/],
  ["push HEAD while on main", "git push -u origin HEAD", "main", /push to main/],
  ["push --all", "git push --all origin", "feature", /push to main/],
  ["push to main after cd", "cd ../other && git push origin main", "feature", /push to main/],
  ["push to main with -C", "git -C ../other push origin main", "feature", /push to main/],
  ["push to main after other commands", "npm run check && git push origin main", "feature", /push to main/],
  ["--force", "git push --force origin feature", "feature", /force-with-lease/],
  ["-f", "git push -f", "feature", /force-with-lease/],
  ["+refspec", "git push origin +feature", "feature", /force-with-lease/],
  ["commit --no-verify", "git commit --no-verify -m x", "feature", /Skipping git hooks/],
  ["commit -n", "git commit -nm x", "feature", /Skipping git hooks/],
  ["push --no-verify", "git push --no-verify origin feature", "feature", /Skipping git hooks/],
  ["hooksPath override with -c (allowed by the old guard)", "git -c core.hooksPath=/dev/null commit -m x", "feature", /core\.hooksPath/],
  ["set hooksPath", "git config core.hooksPath /tmp/hooks", "feature", /core\.hooksPath/],
  ["unset hooksPath", "git config --unset core.hooksPath", "feature", /core\.hooksPath/],
  ["reset --hard", "git reset --hard origin/main", "feature", /throws away work/],
  ["clean -fd", "git clean -fd", "feature", /throws away work/],
];

describe("guard-bash", () => {
  describe("allows", () => {
    for (const [name, command, branch] of allowed) {
      it(name, () => assert.equal(findViolation(command, on(branch)), null));
    }
  });
  describe("denies", () => {
    for (const [name, command, branch, reason] of denied) {
      it(name, () => assert.match(findViolation(command, on(branch)) ?? "allowed", reason));
    }
  });
});
