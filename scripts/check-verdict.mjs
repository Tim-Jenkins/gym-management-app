import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const VERDICT = /VERDICT:?\s*\**\s*(PASS|ISSUES|BLOCKED)\**\s+on\s+(?:head\s+)?`?([0-9a-f]{7,40})\b/g;
const TRUSTED = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);

export function parseVerdicts(comments) {
  return comments
    .filter((comment) => TRUSTED.has(comment.author_association))
    .flatMap((comment) => [...comment.body.matchAll(VERDICT)].map(([, verdict, sha]) => ({ verdict, sha })));
}

export function judge({ verdicts, head, resolve, isAncestor, changedSince, prFiles }) {
  const latest = new Map();
  for (const { verdict, sha } of verdicts) {
    const commit = resolve(sha);
    if (commit !== undefined) latest.set(commit, verdict);
  }
  if (latest.get(head) === "PASS") return { ok: true, reason: `verifier passed the head ${head.slice(0, 7)}` };
  if (latest.has(head)) return { ok: false, reason: `the verifier's latest verdict on the head ${head.slice(0, 7)} is ${latest.get(head)}` };
  const reasons = [];
  for (const [commit, verdict] of latest) {
    if (verdict !== "PASS" || !isAncestor(commit, head)) continue;
    const overlap = changedSince(commit).filter((file) => prFiles.includes(file));
    if (overlap.length === 0) return { ok: true, reason: `verifier passed ${commit.slice(0, 7)}; since then only main moved, touching none of this PR's files` };
    reasons.push(`verifier passed ${commit.slice(0, 7)}, but since then these files of this PR changed: ${overlap.join(", ")}`);
  }
  if (reasons.length > 0) return { ok: false, reason: `${reasons.join("; ")}. Run the verifier on the head ${head.slice(0, 7)} and post its verdict.` };
  return {
    ok: false,
    reason: `no verifier verdict covers the head ${head.slice(0, 7)}. Run the verifier on it and post "Verifier: VERDICT: PASS on ${head}" as a PR comment.`,
  };
}

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

function files(output) {
  return output.split("\n").filter(Boolean);
}

function main() {
  const [base, head, commentsFile] = process.argv.slice(2);
  if (!base || !head || !commentsFile) {
    console.error("usage: node scripts/check-verdict.mjs <base-ref> <head-sha> <comments.jsonl>");
    process.exit(2);
  }
  const comments = files(readFileSync(commentsFile, "utf8")).map((line) => JSON.parse(line));
  const headSha = git("rev-parse", "--verify", `${head}^{commit}`);
  const result = judge({
    verdicts: parseVerdicts(comments),
    head: headSha,
    resolve(sha) {
      try {
        return git("rev-parse", "--verify", "--quiet", `${sha}^{commit}`);
      } catch {
        return undefined;
      }
    },
    isAncestor(commit, descendant) {
      try {
        git("merge-base", "--is-ancestor", commit, descendant);
        return true;
      } catch {
        return false;
      }
    },
    changedSince: (commit) => files(git("diff", "--name-only", commit, headSha)),
    prFiles: files(git("diff", "--name-only", `${base}...${headSha}`)),
  });
  console.log(`check-verdict: ${result.reason}`);
  process.exit(result.ok ? 0 : 1);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
