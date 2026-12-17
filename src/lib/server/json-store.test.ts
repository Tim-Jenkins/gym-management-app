import "server-only";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { collection, createStore, readCollection, type Writer, WriteOutsideChangeError } from "./json-store";

let dataDir = "";
const previousDataDir = process.env["DATA_DIR"];

beforeEach(async () => {
  dataDir = await mkdtemp(path.join(tmpdir(), "json-store-"));
  process.env["DATA_DIR"] = dataDir;
});

afterEach(async () => {
  if (previousDataDir === undefined) delete process.env["DATA_DIR"];
  else process.env["DATA_DIR"] = previousDataDir;
  await rm(dataDir, { recursive: true, force: true });
});

const NAMES = collection("names", z.string());

function nextTick(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

describe("a store's changes", () => {
  it("keep every write when changes overlap", async () => {
    const store = createStore();
    const add = (name: string) =>
      store.change(async (writer) => {
        const names = await readCollection(NAMES);
        await nextTick();
        await writer.write(NAMES, [...names, name]);
      });
    await Promise.all(["Ana", "Ben", "Cy", "Dee", "Eve"].map(add));
    expect((await readCollection(NAMES)).sort()).toEqual(["Ana", "Ben", "Cy", "Dee", "Eve"]);
  });

  it("refuse a write made with a writer whose change has finished", async () => {
    const store = createStore();
    let kept: Writer | undefined;
    await store.change(async (writer) => {
      kept = writer;
      await writer.write(NAMES, ["Ana"]);
    });
    if (kept === undefined) throw new Error("the change never ran");
    await expect(kept.write(NAMES, ["Ben"])).rejects.toBeInstanceOf(WriteOutsideChangeError);
    expect(await readCollection(NAMES)).toEqual(["Ana"]);
  });

  it("run the next change after one fails", async () => {
    const store = createStore();
    const failed = store.change(() => Promise.reject(new Error("disk full")));
    const next = store.change(async (writer) => {
      await writer.write(NAMES, ["Ana"]);
      return "saved";
    });
    await expect(failed).rejects.toThrow("disk full");
    expect(await next).toBe("saved");
  });
});
