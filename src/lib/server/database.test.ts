import "server-only";
import { sql } from "drizzle-orm";
import { Client } from "pg";
import { afterEach, describe, expect, it } from "vitest";
import { accounts } from "./schema";
import { closeDatabase, database, DATABASE_STALL_TIMEOUT_MS } from "./database";
import { proxyThatCanGoSilent } from "./silent-database";
import { changeTogether } from "./store";
import { setUpTestDatabase } from "./test-database";

setUpTestDatabase();

const LONG_LEGITIMATE_WORK_MS = 7_000;

function testDatabaseUrl(): string {
  const url = process.env["DATABASE_URL"];
  if (url === undefined) throw new Error("setUpTestDatabase sets DATABASE_URL before each test.");
  return url;
}

describe("the database pool", () => {
  let reachableUrl: string | undefined;

  afterEach(async () => {
    if (reachableUrl === undefined) return;
    await closeDatabase();
    process.env["DATABASE_URL"] = reachableUrl;
    reachableUrl = undefined;
  });

  it("fails a change soon after its open connection's database goes silent, and drops that connection", { timeout: 60_000 }, async () => {
    reachableUrl = testDatabaseUrl();
    const proxy = await proxyThatCanGoSilent(reachableUrl);
    try {
      process.env["DATABASE_URL"] = proxy.url;
      await changeTogether([accounts], () => Promise.resolve("done"));
      expect(proxy.openConnections()).toBe(1);
      proxy.goSilent();
      const started = Date.now();
      await expect(changeTogether([accounts], () => Promise.resolve("done"))).rejects.toThrow();
      expect(Date.now() - started).toBeLessThan(DATABASE_STALL_TIMEOUT_MS + 3_000);
      await expect.poll(() => proxy.openConnections()).toBe(0);
      await closeDatabase();
    } finally {
      await proxy.close();
    }
  });

  it("still runs a query that takes several seconds to answer", { timeout: 30_000 }, async () => {
    const result = await database().execute(sql`select pg_sleep(${LONG_LEGITIMATE_WORK_MS / 1000}), 'done' as outcome`);
    expect(result.rows[0]).toMatchObject({ outcome: "done" });
  });

  it("still runs a change that waits several seconds for another change's lock", { timeout: 30_000 }, async () => {
    const other = new Client({ connectionString: testDatabaseUrl() });
    await other.connect();
    try {
      await other.query("begin");
      await other.query("lock table accounts in share row exclusive mode");
      const started = Date.now();
      const waiting = changeTogether([accounts], () => Promise.resolve("done"));
      await new Promise((resolve) => {
        setTimeout(resolve, LONG_LEGITIMATE_WORK_MS);
      });
      await other.query("commit");
      expect(await waiting).toBe("done");
      expect(Date.now() - started).toBeGreaterThanOrEqual(LONG_LEGITIMATE_WORK_MS);
    } finally {
      await other.end();
    }
  });
});
