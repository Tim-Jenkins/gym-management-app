import "server-only";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addMember, listMembers } from "./repository";

let dataDir = "";
const previousDataDir = process.env["DATA_DIR"];

beforeEach(async () => {
  dataDir = await mkdtemp(path.join(tmpdir(), "members-repository-"));
  process.env["DATA_DIR"] = dataDir;
});

afterEach(async () => {
  if (previousDataDir === undefined) delete process.env["DATA_DIR"];
  else process.env["DATA_DIR"] = previousDataDir;
  await rm(dataDir, { recursive: true, force: true });
});

function add(name: string, email = `${name.toLowerCase()}@example.com`) {
  return addMember({ name, email, membership: null });
}

describe("members added at the same moment", () => {
  it("keeps every member", async () => {
    const results = await Promise.all(["Ana", "Ben", "Cy", "Dee", "Eve"].map((name) => add(name)));
    expect(results.every((result) => result.ok)).toBe(true);
    expect((await listMembers()).map((member) => member.name).sort()).toEqual(["Ana", "Ben", "Cy", "Dee", "Eve"]);
  });

  it("stores one member when the same email is added twice at once", async () => {
    const results = await Promise.all([add("Ana", "ana@example.com"), add("Another Ana", "ana@example.com")]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(await listMembers()).toHaveLength(1);
  });
});
