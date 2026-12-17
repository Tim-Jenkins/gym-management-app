import "server-only";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { listClassTypes } from "@/features/class-types";
import { addMember, listMembers } from "@/features/members";
import { listSessions } from "@/features/sessions";
import { loadDemoDataIntoEmptyGym } from "./load";

let dataDir = "";
const previousDataDir = process.env["DATA_DIR"];

beforeEach(async () => {
  dataDir = await mkdtemp(path.join(tmpdir(), "demo-data-load-"));
  process.env["DATA_DIR"] = dataDir;
});

afterEach(async () => {
  if (previousDataDir === undefined) delete process.env["DATA_DIR"];
  else process.env["DATA_DIR"] = previousDataDir;
  await rm(dataDir, { recursive: true, force: true });
});

describe("loadDemoDataIntoEmptyGym", () => {
  it("fills an empty gym with 12 members, 5 class types and 24 sessions", async () => {
    const result = await loadDemoDataIntoEmptyGym(new Date());
    expect(result).toEqual({ ok: true, loaded: { members: 12, classTypes: 5, sessions: 24 } });
  });

  it("loads once when asked twice at the same moment", async () => {
    const results = await Promise.all([loadDemoDataIntoEmptyGym(new Date()), loadDemoDataIntoEmptyGym(new Date())]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect((await listMembers()).length).toBe(12);
    expect((await listClassTypes()).length).toBe(5);
    expect((await listSessions()).length).toBe(24);
  });

  it("keeps members added while demo data is loading its members", async () => {
    const loading = loadDemoDataIntoEmptyGym(new Date());
    while ((await listMembers()).length === 0) await new Promise((resolve) => setImmediate(resolve));
    const added = await Promise.all(
      ["one", "two", "three"].map((name) => addMember({ name: `Real ${name}`, email: `${name}@example.com`, membership: null })),
    );
    expect(await loading).toMatchObject({ ok: true });
    expect(added.every((result) => result.ok)).toBe(true);
    expect((await listMembers()).length).toBe(15);
  });

  it("loads nothing into a gym that already has a member", async () => {
    await addMember({ name: "Real Person", email: "real@example.com", membership: null });
    expect(await loadDemoDataIntoEmptyGym(new Date())).toEqual({ ok: false });
    expect((await listMembers()).length).toBe(1);
    expect(await listClassTypes()).toEqual([]);
    expect(await listSessions()).toEqual([]);
  });
});
