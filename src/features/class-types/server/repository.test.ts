import "server-only";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addClassType, listClassTypes } from "./repository";

let dataDir = "";
const previousDataDir = process.env["DATA_DIR"];

beforeEach(async () => {
  dataDir = await mkdtemp(path.join(tmpdir(), "class-types-repository-"));
  process.env["DATA_DIR"] = dataDir;
});

afterEach(async () => {
  if (previousDataDir === undefined) delete process.env["DATA_DIR"];
  else process.env["DATA_DIR"] = previousDataDir;
  await rm(dataDir, { recursive: true, force: true });
});

function add(name: string) {
  return addClassType({ name, defaultDurationMinutes: 45, defaultCapacity: 20 });
}

describe("class types added at the same moment", () => {
  it("keeps every class type", async () => {
    const results = await Promise.all(["Spin", "Yoga", "HIIT", "Pilates", "Boxing"].map(add));
    expect(results.every((result) => result.ok)).toBe(true);
    expect((await listClassTypes()).map((classType) => classType.name)).toEqual(["Boxing", "HIIT", "Pilates", "Spin", "Yoga"]);
  });

  it("stores one class type when the same name is added twice at once", async () => {
    const results = await Promise.all([add("Spin"), add("spin")]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(await listClassTypes()).toHaveLength(1);
  });
});
