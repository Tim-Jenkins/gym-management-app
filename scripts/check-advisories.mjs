import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const GHSA = /\bGHSA(-[23456789cfghjmpqrvwx]{4}){3}\b/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY = 24 * 60 * 60 * 1000;
export const MAX_ALLOWLIST_DAYS = 90;

export function criticalAdvisories(report) {
  if (report === null || typeof report !== "object" || typeof report.vulnerabilities !== "object" || report.vulnerabilities === null) {
    const detail = [report?.error?.code, report?.error?.summary, report?.message].filter(Boolean).join(" ") || "no vulnerabilities object";
    throw new Error(`npm audit did not return a report: ${detail}`);
  }
  const found = new Map();
  for (const vulnerability of Object.values(report.vulnerabilities)) {
    for (const via of vulnerability.via ?? []) {
      if (typeof via !== "object" || via.severity !== "critical") continue;
      const id = GHSA.exec(via.url ?? "")?.[0] ?? `npm-${via.source}`;
      const key = `${id} ${via.name}`;
      if (found.has(key)) continue;
      found.set(key, { id, package: via.name, range: via.range, title: via.title, url: via.url, fixAvailable: Boolean(report.vulnerabilities[via.name]?.fixAvailable) });
    }
  }
  return [...found.values()].toSorted((a, b) => `${a.id} ${a.package}`.localeCompare(`${b.id} ${b.package}`));
}

export function readAllowlist(entries, today) {
  const problems = [];
  const accepted = new Map();
  if (!Array.isArray(entries)) return { accepted, problems: ["the allowlist must be a JSON array"] };
  entries.forEach((entry, index) => {
    const where = `allowlist entry ${index + 1}${typeof entry?.id === "string" ? ` (${entry.id})` : ""}`;
    if (typeof entry?.id !== "string" || !(GHSA.test(entry.id) || /^npm-\d+$/.test(entry.id))) {
      problems.push(`${where} needs an "id": the advisory's GHSA id`);
      return;
    }
    if (typeof entry.reason !== "string" || entry.reason.trim().length < 20) {
      problems.push(`${where} needs a "reason" of at least 20 characters saying why the advisory doesn't apply or can't be fixed yet`);
      return;
    }
    const expires = typeof entry.expires === "string" && DATE.test(entry.expires) ? Date.parse(`${entry.expires}T00:00:00Z`) : Number.NaN;
    if (Number.isNaN(expires) || new Date(expires).toISOString().slice(0, 10) !== entry.expires) {
      problems.push(`${where} needs an "expires" date as YYYY-MM-DD`);
      return;
    }
    const start = Date.parse(`${today}T00:00:00Z`);
    if (expires <= start) {
      problems.push(`${where} expired on ${entry.expires}: upgrade the dependency, or review the advisory again and set a new expiry`);
      return;
    }
    if (expires - start > MAX_ALLOWLIST_DAYS * DAY) {
      problems.push(`${where} expires ${entry.expires}, more than ${MAX_ALLOWLIST_DAYS} days away: set an expiry within ${MAX_ALLOWLIST_DAYS} days so it gets reviewed again`);
      return;
    }
    accepted.set(entry.id, entry);
  });
  return { accepted, problems };
}

export function judge({ report, allowlist, today }) {
  const advisories = criticalAdvisories(report);
  const { accepted, problems } = readAllowlist(allowlist, today);
  const failing = advisories.filter((advisory) => !accepted.has(advisory.id));
  const allowed = advisories.filter((advisory) => accepted.has(advisory.id));
  const lines = [];
  for (const advisory of failing) {
    const fix = advisory.fixAvailable ? "a fixed version exists: upgrade it, e.g. with npm audit fix" : "no fixed version yet: replace the dependency, or accept it in the allowlist with a reason and expiry";
    const link = advisory.url ? ` ${advisory.url}` : "";
    lines.push(`critical advisory ${advisory.id} in ${advisory.package} ${advisory.range}: ${advisory.title}${link} (${fix})`);
  }
  for (const advisory of allowed) {
    const entry = accepted.get(advisory.id);
    lines.push(`accepted until ${entry.expires}: ${advisory.id} in ${advisory.package} (${entry.reason})`);
  }
  for (const id of accepted.keys()) {
    if (!advisories.some((advisory) => advisory.id === id)) lines.push(`allowlist entry ${id} no longer matches any critical advisory: remove it`);
  }
  lines.push(...problems);
  const ok = failing.length === 0 && problems.length === 0;
  lines.push(ok ? `no unaccepted critical advisories (${advisories.length} critical, ${allowed.length} accepted)` : `${failing.length} unaccepted critical advisories, ${problems.length} allowlist problems`);
  return { ok, lines };
}

function audit() {
  try {
    return execFileSync("npm", ["audit", "--json", "--include=dev", "--include=optional", "--include=peer"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
  } catch (error) {
    if (typeof error.stdout === "string" && error.stdout.trim() !== "") return error.stdout;
    throw error;
  }
}

function main() {
  const [allowlistFile, reportFile] = process.argv.slice(2);
  if (!allowlistFile) {
    console.error("usage: node scripts/check-advisories.mjs <allowlist.json> [npm-audit-report.json]");
    process.exit(2);
  }
  const report = JSON.parse(reportFile ? readFileSync(reportFile, "utf8") : audit());
  const allowlist = JSON.parse(readFileSync(allowlistFile, "utf8"));
  const result = judge({ report, allowlist, today: new Date().toISOString().slice(0, 10) });
  for (const line of result.lines) console.log(`check-advisories: ${line}`);
  process.exit(result.ok ? 0 : 1);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
