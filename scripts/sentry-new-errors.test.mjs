import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("./sentry-new-errors.mjs", import.meta.url));
const fixture = (name) => readFileSync(fileURLToPath(new URL(`./fixtures/sentry/${name}`, import.meta.url)), "utf8");

const RELEASE = "0123456789abcdef0123456789abcdef01234567";
const LIVE_AT = "2026-12-28T09:00:00Z";

let server;
let sentryUrl;
let answer;
const requests = [];

before(async () => {
  server = createServer((request, response) => {
    requests.push({ url: new URL(request.url, "http://sentry.test"), authorization: request.headers.authorization });
    response.writeHead(answer.status, { "content-type": "application/json" });
    response.end(answer.body);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  sentryUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.close();
});

function run(args, env = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [SCRIPT, ...args], {
      env: { PATH: process.env.PATH, SENTRY_AUTH_TOKEN: "sntrys_test", SENTRY_ORG: "gym-kitchen", SENTRY_PROJECT: "gym-management-app", SENTRY_URL: sentryUrl, ...env },
    });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    child.on("close", (status) => resolve({ status, output }));
  });
}

describe("the post-deploy check for new Sentry errors", () => {
  it("fails a deploy whose release threw a new error after it went live, naming the issue", async () => {
    answer = { status: 200, body: fixture("issues-new-error.json") };
    const result = await run([RELEASE, LIVE_AT]);
    assert.equal(result.status, 1, result.output);
    assert.match(result.output, /1 new error for release 0123456789abcdef0123456789abcdef01234567 in production since 2026-12-28T09:00:00.000Z, so this deploy failed/);
    assert.match(result.output, /GYM-MANAGEMENT-APP-7 Error: Deliberate error .* \(3 events, first seen 2026-12-28T09:02:14.118000Z\) https:\/\/gym-kitchen.sentry.io\/issues\/6203817742\//);
    assert.doesNotMatch(result.output, /GYM-MANAGEMENT-APP-5/, "an issue first seen before the deploy went live is not new");
  });

  it("counts an issue Sentry matched as new when its first-seen time is missing or unreadable", async () => {
    answer = { status: 200, body: JSON.stringify([{ shortId: "GYM-9", title: "Error: no first seen", count: "1", firstSeen: null, permalink: "https://gym-kitchen.sentry.io/issues/9/" }]) };
    const result = await run([RELEASE, LIVE_AT]);
    assert.equal(result.status, 1, result.output);
    assert.match(result.output, /GYM-9 Error: no first seen/);
  });

  it("passes a deploy with no new errors", async () => {
    answer = { status: 200, body: fixture("issues-none.json") };
    const result = await run([RELEASE, LIVE_AT, "preview"]);
    assert.equal(result.status, 0, result.output);
    assert.match(result.output, /no new errors for release .* in preview since 2026-12-28T09:00:00.000Z/);
  });

  it("asks Sentry for error issues first seen in this release, environment and project since the deploy, with the token", async () => {
    answer = { status: 200, body: fixture("issues-none.json") };
    requests.length = 0;
    await run([RELEASE, LIVE_AT]);
    const [request] = requests;
    assert.equal(request.url.pathname, "/api/0/organizations/gym-kitchen/issues/");
    assert.equal(request.authorization, "Bearer sntrys_test");
    assert.equal(request.url.searchParams.get("project"), "gym-management-app");
    assert.equal(request.url.searchParams.get("environment"), "production");
    assert.equal(request.url.searchParams.get("query"), `issue.category:error firstRelease:"${RELEASE}" firstSeen:>=2026-12-28T09:00:00.000Z`);
    assert.equal(request.url.searchParams.get("start"), "2026-12-28T09:00:00.000Z");
  });

  it("doesn't call a deploy clean when Sentry refuses the token", async () => {
    answer = { status: 401, body: fixture("unauthorized.json") };
    const result = await run([RELEASE, LIVE_AT]);
    assert.equal(result.status, 2, result.output);
    assert.match(result.output, /couldn't ask Sentry, so the deployment isn't proven clean: Sentry answered 401 .*Invalid token/);
  });

  it("doesn't call a deploy clean when Sentry can't be reached", async () => {
    const result = await run([RELEASE, LIVE_AT], { SENTRY_URL: "http://127.0.0.1:1" });
    assert.equal(result.status, 2, result.output);
    assert.match(result.output, /couldn't ask Sentry/);
  });

  it("names every missing argument and setting", async () => {
    for (const loose of ["1", "2026-12-28", "28/12/2026 09:00"]) {
      const looseResult = await run([RELEASE, loose]);
      assert.equal(looseResult.status, 2, `${loose}: ${looseResult.output}`);
    }
    const result = await run(["", "yesterday"], { SENTRY_AUTH_TOKEN: "", SENTRY_ORG: "", SENTRY_PROJECT: "" });
    assert.equal(result.status, 2, result.output);
    for (const expected of ["give the release", 'not "yesterday"', "set SENTRY_AUTH_TOKEN", "set SENTRY_ORG", "set SENTRY_PROJECT", "usage:"]) assert.ok(result.output.includes(expected), `${expected} in ${result.output}`);
  });
});
