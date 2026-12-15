import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

export async function readHookInput() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString("utf8").trim();
  return text ? JSON.parse(text) : {};
}

// Hooks run with CLAUDE_PROJECT_DIR set to the main checkout, even for a subagent
// working in a git worktree. Resolve everything against the checkout that actually
// holds the file (or the session's cwd), so gates apply inside worktrees too.
export function locate(target) {
  let dir = path.dirname(target);
  const rest = [path.basename(target)];
  while (!existsSync(dir) && path.dirname(dir) !== dir) {
    rest.unshift(path.basename(dir));
    dir = path.dirname(dir);
  }
  const result = spawnSync("git", ["rev-parse", "--show-toplevel", "--show-prefix"], { cwd: dir, encoding: "utf8" });
  if (result.status !== 0) return null;
  const [root, prefix = ""] = result.stdout.split("\n");
  return { root, relative: `${prefix}${rest.join("/")}` };
}

export function sessionRoot(input) {
  const cwd = input.cwd ?? process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
  return locate(path.join(cwd, "_"))?.root ?? cwd;
}
