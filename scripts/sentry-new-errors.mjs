import { pathToFileURL } from "node:url";

export const USAGE = "usage: node scripts/sentry-new-errors.mjs <release> <since> [environment]\n  release: the deployment's release, its commit SHA (VERCEL_GIT_COMMIT_SHA)\n  since: when the deployment went live, as an ISO-8601 time such as 2026-12-28T09:00:00Z\n  environment: the Sentry environment to check, default production\nneeds SENTRY_AUTH_TOKEN (scope event:read), SENTRY_ORG and SENTRY_PROJECT; SENTRY_URL defaults to https://sentry.io";

const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

export class SetupError extends Error {}

export function readRequest(args, env) {
  const [release, since, environment = "production"] = args;
  const problems = [];
  if (!release) problems.push("give the release (the deployment's commit SHA)");
  const sinceTime = ISO_TIME.test(since ?? "") ? Date.parse(since) : Number.NaN;
  if (Number.isNaN(sinceTime)) problems.push(`give <since> as an ISO-8601 time, such as 2026-12-28T09:00:00Z${since ? `, not ${JSON.stringify(since)}` : ""}`);
  for (const name of ["SENTRY_AUTH_TOKEN", "SENTRY_ORG", "SENTRY_PROJECT"]) {
    if (!env[name]) problems.push(`set ${name}`);
  }
  if (problems.length > 0) throw new SetupError(`${problems.join("; ")}\n${USAGE}`);
  return {
    release,
    since: new Date(sinceTime).toISOString(),
    environment,
    org: env.SENTRY_ORG,
    project: env.SENTRY_PROJECT,
    token: env.SENTRY_AUTH_TOKEN,
    sentryUrl: (env.SENTRY_URL || "https://sentry.io").replace(/\/+$/, ""),
  };
}

export function issuesUrl(request, now) {
  const url = new URL(`${request.sentryUrl}/api/0/organizations/${encodeURIComponent(request.org)}/issues/`);
  url.searchParams.set("project", request.project);
  url.searchParams.set("environment", request.environment);
  url.searchParams.set("query", `issue.category:error firstRelease:"${request.release}" firstSeen:>=${request.since}`);
  url.searchParams.set("start", request.since);
  url.searchParams.set("end", now.toISOString());
  url.searchParams.set("sort", "new");
  url.searchParams.set("limit", "100");
  return url;
}

export async function newErrors(request, { fetch = globalThis.fetch, now = new Date() } = {}) {
  const url = issuesUrl(request, now);
  const response = await fetch(url, { headers: { authorization: `Bearer ${request.token}`, accept: "application/json" } });
  const body = await response.text();
  if (!response.ok) throw new Error(`Sentry answered ${response.status} for ${url.pathname}: ${body.slice(0, 300)}`);
  const issues = JSON.parse(body);
  if (!Array.isArray(issues)) throw new Error(`Sentry's issue list wasn't a JSON array: ${body.slice(0, 300)}`);
  const since = Date.parse(request.since);
  return issues
    .filter((issue) => !(Date.parse(issue.firstSeen) < since))
    .map((issue) => ({ shortId: issue.shortId, title: issue.title, count: Number(issue.count), firstSeen: issue.firstSeen, permalink: issue.permalink }));
}

async function main() {
  let request;
  try {
    request = readRequest(process.argv.slice(2), process.env);
  } catch (error) {
    console.error(`sentry-new-errors: ${error.message}`);
    process.exit(2);
  }
  let issues;
  try {
    issues = await newErrors(request);
  } catch (error) {
    console.error(`sentry-new-errors: couldn't ask Sentry, so the deployment isn't proven clean: ${error.message}`);
    process.exit(2);
  }
  const where = `release ${request.release} in ${request.environment} since ${request.since}`;
  if (issues.length === 0) {
    console.log(`sentry-new-errors: no new errors for ${where}`);
    return;
  }
  console.log(`sentry-new-errors: ${issues.length} new error${issues.length === 1 ? "" : "s"} for ${where}, so this deploy failed:`);
  for (const issue of issues) console.log(`- ${issue.shortId} ${issue.title} (${issue.count} event${issue.count === 1 ? "" : "s"}, first seen ${issue.firstSeen}) ${issue.permalink}`);
  process.exit(1);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main();
