import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { judge, parseVerdicts } from "./check-verdict.mjs";

const HEAD = "65111cb10675074403135348b6637d2f25163d90";
const EARLIER = "8fe32f2a7fb04abdf370f66bc1e104dfc9285418";

function comment(body, author_association = "OWNER") {
  return { body, author_association };
}

function decide(comments, { changedSinceEarlier = [], prFiles = ["CLAUDE.md", "src/a.ts"] } = {}) {
  return judge({
    verdicts: parseVerdicts(comments),
    head: HEAD,
    resolve: (sha) => [HEAD, EARLIER].find((full) => full.startsWith(sha)),
    isAncestor: (commit) => commit === EARLIER,
    changedSince: (commit) => (commit === EARLIER ? changedSinceEarlier : []),
    prFiles,
  }).ok;
}

describe("parseVerdicts", () => {
  it("reads the verdict formats verifiers have posted", () => {
    assert.deepEqual(
      parseVerdicts([
        comment("Verifier: VERDICT: PASS on 3bccd1faa74ea00bb3e66f0f6d852f18f41e6e99. Gates pass"),
        comment("Verifier: **VERDICT: PASS** on 8d3274f4f9db77a6fff7de33c543a538ae887a1a. check pass"),
        comment("Verifier verdict: **VERDICT: ISSUES** on head `7e8e86db33c0e8c4c0a0050f905fa596d6ef4d3f` (base 533951b)."),
        comment("Verifier: VERDICT: PASS on head 3bccd1f"),
      ]),
      [
        { verdict: "PASS", sha: "3bccd1faa74ea00bb3e66f0f6d852f18f41e6e99" },
        { verdict: "PASS", sha: "8d3274f4f9db77a6fff7de33c543a538ae887a1a" },
        { verdict: "ISSUES", sha: "7e8e86db33c0e8c4c0a0050f905fa596d6ef4d3f" },
        { verdict: "PASS", sha: "3bccd1f" },
      ],
    );
  });

  it("ignores a verdict without a commit, and comments from outside the repo", () => {
    assert.deepEqual(parseVerdicts([comment("VERDICT: PASS"), comment(`Verifier: VERDICT: PASS on ${HEAD}`, "NONE")]), []);
  });
});

describe("judge", () => {
  it("fails a PR with no verdict (#17, #24, #26 merged like this)", () => assert.equal(decide([comment("LGTM")]), false));

  it("passes when the verifier passed the head", () => assert.equal(decide([comment(`Verifier: VERDICT: PASS on ${HEAD}`)]), true));

  it("fails when the latest verdict on the head is ISSUES", () =>
    assert.equal(decide([comment(`Verifier: VERDICT: PASS on ${HEAD}`), comment(`Verifier: VERDICT: ISSUES on ${HEAD}`)]), false));

  it("passes a clean update from main that touched none of the PR's files (#39)", () =>
    assert.equal(decide([comment(`Verifier: VERDICT: PASS on ${EARLIER}`)], { changedSinceEarlier: ["src/features/members/server/repository.ts"] }), true));

  it("fails an update from main that touched one of the PR's files (#37 at 65111cb: CLAUDE.md)", () =>
    assert.equal(decide([comment(`Verifier: VERDICT: PASS on ${EARLIER}`)], { changedSinceEarlier: ["CLAUDE.md"] }), false));

  it("fails a commit the verifier never saw, added after its verdict", () =>
    assert.equal(decide([comment(`Verifier: VERDICT: PASS on ${EARLIER}`)], { changedSinceEarlier: ["src/a.ts"] }), false));

  it("fails a verdict on a commit that isn't an ancestor of the head", () =>
    assert.equal(
      judge({
        verdicts: [{ verdict: "PASS", sha: "abcdef1" }],
        head: HEAD,
        resolve: () => "abcdef1000000000000000000000000000000000",
        isAncestor: () => false,
        changedSince: () => [],
        prFiles: [],
      }).ok,
      false,
    ));
});
