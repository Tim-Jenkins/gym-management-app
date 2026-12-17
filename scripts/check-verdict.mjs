import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const VERDICT = /^\s*VERDICT: (PASS|ISSUES|BLOCKED) on ([0-9a-f]{40})\b/;
const TRUSTED = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);

export function parseVerdicts(comments) {
  return comments
    .filter((comment) => TRUSTED.has(comment.author_association))
    .toSorted((a, b) => (a.updated_at ?? "").localeCompare(b.updated_at ?? ""))
    .flatMap((comment) => {
      const match = VERDICT.exec(comment.body);
      return match === null ? [] : [{ verdict: match[1], sha: match[2] }];
    });
}

export function judge({ verdicts, head, resolve, isAncestor, changedSince, prFilesAt, prPatchAt }) {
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
    const prFiles = new Set([...prFilesAt(commit), ...prFilesAt(head)]);
    const overlap = changedSince(commit).filter((file) => prFiles.has(file));
    if (overlap.length > 0) {
      reasons.push(`verifier passed ${commit.slice(0, 7)}, but since then these files of this PR changed: ${overlap.join(", ")}`);
      continue;
    }
    if (prPatchAt(commit) !== prPatchAt(head)) {
      reasons.push(`verifier passed ${commit.slice(0, 7)}, but this PR's own changes differ since then`);
      continue;
    }
    return { ok: true, reason: `verifier passed ${commit.slice(0, 7)}; since then only main moved, touching none of this PR's files` };
  }
  const remedy = `Run the verifier on the head ${head.slice(0, 7)} and have it post its report on this PR.`;
  if (reasons.length > 0) return { ok: false, reason: `${reasons.join("; ")}. ${remedy}` };
  return { ok: false, reason: `no verifier verdict covers the head ${head.slice(0, 7)}. ${remedy}` };
}

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 }).trim();
}

function patchId(diff) {
  if (diff === "") return "";
  return execFileSync("git", ["patch-id", "--stable"], { input: diff, encoding: "utf8" }).split(" ")[0];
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
    prFilesAt: (commit) => files(git("diff", "--name-only", `${base}...${commit}`)),
    prPatchAt: (commit) => patchId(git("diff", `${base}...${commit}`)),
  });
  console.log(`check-verdict: ${result.reason}`);
  process.exit(result.ok ? 0 : 1);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
