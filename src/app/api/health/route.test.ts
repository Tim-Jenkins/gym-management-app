import "server-only";
import { afterEach, describe, expect, it } from "vitest";
import { closeDatabase, DATABASE_CONNECTION_TIMEOUT_MS, DATABASE_STALL_TIMEOUT_MS } from "@/lib/server/database";
import { listenAndNeverReply, proxyThatCanGoSilent } from "@/lib/server/silent-database";
import { setUpTestDatabase } from "@/lib/server/test-database";
import { studioInTimeZone } from "@/lib/studio-time-zone-for-tests";
import { GET } from "./route";

studioInTimeZone("Australia/Melbourne");
setUpTestDatabase();

const UNREACHABLE_DATABASE = "postgres://nobody@127.0.0.1:1/unreachable";
const A_FEW_SECONDS = DATABASE_CONNECTION_TIMEOUT_MS + 3_000;

describe("the health check", () => {
  let reachableUrl: string | undefined;

  afterEach(async () => {
    if (reachableUrl === undefined) return;
    await closeDatabase();
    process.env["DATABASE_URL"] = reachableUrl;
    reachableUrl = undefined;
  });

  it("reports healthy with HTTP 200 when the database answers", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, database: "reachable", studioTimeZone: "Australia/Melbourne" });
  });

  it("reports unhealthy with HTTP 503 when the database can't be reached", async () => {
    reachableUrl = process.env["DATABASE_URL"];
    process.env["DATABASE_URL"] = UNREACHABLE_DATABASE;
    const response = await GET();
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ ok: false, database: "unreachable" });
  });

  it("reports unhealthy with HTTP 503 within a few seconds when the database never answers", { timeout: 20_000 }, async () => {
    const silent = await listenAndNeverReply();
    try {
      reachableUrl = process.env["DATABASE_URL"];
      process.env["DATABASE_URL"] = silent.url;
      const started = Date.now();
      const response = await GET();
      expect(Date.now() - started).toBeLessThan(A_FEW_SECONDS);
      expect(response.status).toBe(503);
      expect(await response.json()).toMatchObject({ ok: false, database: "unreachable" });
    } finally {
      await silent.close();
    }
  });

  it("reports unhealthy with HTTP 503 soon after an open connection's database goes silent, and drops that connection", { timeout: 60_000 }, async () => {
    reachableUrl = process.env["DATABASE_URL"];
    const proxy = await proxyThatCanGoSilent(reachableUrl ?? "");
    try {
      process.env["DATABASE_URL"] = proxy.url;
      expect((await GET()).status).toBe(200);
      expect(proxy.openConnections()).toBe(1);
      proxy.goSilent();
      const started = Date.now();
      const response = await GET();
      expect(Date.now() - started).toBeLessThan(DATABASE_STALL_TIMEOUT_MS + 3_000);
      expect(response.status).toBe(503);
      expect(await response.json()).toMatchObject({ ok: false, database: "unreachable" });
      await expect.poll(() => proxy.openConnections()).toBe(0);
      await closeDatabase();
    } finally {
      await proxy.close();
    }
  });
});
