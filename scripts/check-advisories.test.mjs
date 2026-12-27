import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { judge } from "./check-advisories.mjs";

const TODAY = "2026-12-27";
const MINIMIST = "GHSA-xvch-5gv4-984h";

const criticalMinimist = {
  auditReportVersion: 2,
  vulnerabilities: {
    minimist: {
      name: "minimist",
      severity: "critical",
      isDirect: false,
      via: [
        {
          source: 1097678,
          name: "minimist",
          dependency: "minimist",
          title: "Prototype Pollution in minimist",
          url: `https://github.com/advisories/${MINIMIST}`,
          severity: "critical",
          range: ">=1.0.0 <1.2.6",
        },
      ],
      effects: ["mkdirp"],
      range: "1.0.0 - 1.2.5",
      fixAvailable: true,
    },
    mkdirp: { name: "mkdirp", severity: "critical", isDirect: true, via: ["minimist"], effects: [], range: "0.4.1 - 0.5.1", fixAvailable: true },
    semver: {
      name: "semver",
      severity: "high",
      isDirect: true,
      via: [{ source: 1101088, name: "semver", title: "semver vulnerable to ReDoS", url: "https://github.com/advisories/GHSA-c2qf-rxjj-qqgw", severity: "high", range: "<5.7.2" }],
      effects: [],
      range: "<5.7.2",
      fixAvailable: true,
    },
  },
};

const onlyHigh = { auditReportVersion: 2, vulnerabilities: { semver: criticalMinimist.vulnerabilities.semver } };
const clean = { auditReportVersion: 2, vulnerabilities: {} };

function entry(overrides = {}) {
  return { id: MINIMIST, reason: "Only reached from a build-time CLI that never parses untrusted arguments.", expires: "2027-01-31", ...overrides };
}

describe("check-advisories", () => {
  it("fails a critical advisory and names it, once, with its package and fix", () => {
    const { ok, lines } = judge({ report: criticalMinimist, allowlist: [], today: TODAY });
    assert.equal(ok, false);
    const named = lines.filter((line) => line.includes(MINIMIST));
    assert.equal(named.length, 1);
    assert.match(named[0], /critical advisory GHSA-xvch-5gv4-984h in minimist >=1\.0\.0 <1\.2\.6: Prototype Pollution in minimist .*upgrade/);
  });

  it("passes when there are no advisories, or none are critical", () => {
    assert.equal(judge({ report: clean, allowlist: [], today: TODAY }).ok, true);
    const high = judge({ report: onlyHigh, allowlist: [], today: TODAY });
    assert.equal(high.ok, true);
    assert.ok(!high.lines.some((line) => line.includes("GHSA-c2qf-rxjj-qqgw")));
  });

  it("passes a critical advisory accepted in the allowlist, and still lists it with its reason and expiry", () => {
    const { ok, lines } = judge({ report: criticalMinimist, allowlist: [entry()], today: TODAY });
    assert.equal(ok, true);
    assert.ok(lines.some((line) => line.startsWith(`accepted until 2027-01-31: ${MINIMIST} in minimist (Only reached`)));
  });

  it("fails an expired allowlist entry, naming it, even though it matches", () => {
    const { ok, lines } = judge({ report: criticalMinimist, allowlist: [entry({ expires: TODAY })], today: TODAY });
    assert.equal(ok, false);
    assert.ok(lines.some((line) => line.includes(`(${MINIMIST}) expired on ${TODAY}`)));
    assert.ok(lines.some((line) => line.startsWith(`critical advisory ${MINIMIST}`)));
  });

  it("fails an allowlist entry without an id, a real reason, or an expiry within 90 days", () => {
    for (const bad of [entry({ id: "minimist" }), entry({ reason: "fine" }), entry({ expires: undefined }), entry({ expires: "31/01/2027" }), entry({ expires: "2027-02-30" }), entry({ expires: "2099-01-01" })]) {
      const { ok } = judge({ report: criticalMinimist, allowlist: [bad], today: TODAY });
      assert.equal(ok, false, JSON.stringify(bad));
    }
    assert.equal(judge({ report: clean, allowlist: {}, today: TODAY }).ok, false);
  });

  it("asks for an allowlist entry that matches nothing to be removed, without failing", () => {
    const { ok, lines } = judge({ report: clean, allowlist: [entry()], today: TODAY });
    assert.equal(ok, true);
    assert.ok(lines.some((line) => line.includes(`${MINIMIST} no longer matches any critical advisory: remove it`)));
  });

  it("fails when npm audit returns an error instead of a report, so an outage is never a pass", () => {
    assert.throws(() => judge({ report: { error: { code: "ENOTFOUND", summary: "request to registry failed" } }, allowlist: [], today: TODAY }), /ENOTFOUND request to registry failed/);
    assert.throws(() => judge({ report: { error: { code: "ENOTFOUND" } }, allowlist: [], today: TODAY }), /did not return a report: ENOTFOUND$/);
  });

  it("the command exits non-zero and names the advisory for a saved npm audit report", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "check-advisories-"));
    try {
      writeFileSync(path.join(dir, "report.json"), JSON.stringify(criticalMinimist));
      writeFileSync(path.join(dir, "allowlist.json"), "[]");
      const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "check-advisories.mjs");
      const run = () => execFileSync("node", [script, path.join(dir, "allowlist.json"), path.join(dir, "report.json")], { encoding: "utf8", stdio: "pipe" });
      assert.throws(run, (error) => error.status === 1 && error.stdout.includes(MINIMIST));
      writeFileSync(path.join(dir, "report.json"), JSON.stringify(clean));
      assert.match(run(), /no unaccepted critical advisories/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
