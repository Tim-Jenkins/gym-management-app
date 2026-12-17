import "server-only";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { collection, createStore, ForeignCollectionError, type Writer, WriteOutsideChangeError, WriteWithoutReadError } from "./json-store";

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
const OTHER = collection("other", z.string());

function nextTick(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

function adder(store: ReturnType<typeof createStore>) {
  return (name: string) =>
    store.change(async (writer) => {
      const names = await writer.read(NAMES);
      await nextTick();
      await writer.write(NAMES, [...names, name]);
    });
}

describe("a store's changes", () => {
  it("keep every write when changes overlap", async () => {
    const add = adder(createStore([NAMES]));
    await Promise.all(["Ana", "Ben", "Cy", "Dee", "Eve"].map(add));
    expect((await createStore([NAMES]).read(NAMES)).sort()).toEqual(["Ana", "Ben", "Cy", "Dee", "Eve"]);
  });

  it("keep every write when two stores own the same collection", async () => {
    const first = adder(createStore([NAMES]));
    const second = adder(createStore([NAMES, OTHER]));
    await Promise.all([first("Ana"), second("Ben"), first("Cy"), second("Dee")]);
    expect((await createStore([NAMES]).read(NAMES)).sort()).toEqual(["Ana", "Ben", "Cy", "Dee"]);
  });

  it("refuse a write to a collection the store doesn't own", async () => {
    const write = createStore([OTHER]).change(async (writer) => {
      const names = await writer.read(NAMES);
      await writer.write(NAMES, [...names, "Ana"]);
    });
    await expect(write).rejects.toBeInstanceOf(ForeignCollectionError);
  });

  it("refuse a write that wasn't read in the same change", async () => {
    const store = createStore([NAMES]);
    const readBefore = await store.read(NAMES);
    await expect(store.change((writer) => writer.write(NAMES, [...readBefore, "Ana"]))).rejects.toBeInstanceOf(WriteWithoutReadError);
    expect(await store.read(NAMES)).toEqual([]);
  });

  it("refuse a write made with a writer whose change has finished", async () => {
    const store = createStore([NAMES]);
    let kept: Writer | undefined;
    await store.change(async (writer) => {
      kept = writer;
      await writer.write(NAMES, [...(await writer.read(NAMES)), "Ana"]);
    });
    if (kept === undefined) throw new Error("the change never ran");
    await expect(kept.write(NAMES, ["Ben"])).rejects.toBeInstanceOf(WriteOutsideChangeError);
    expect(await store.read(NAMES)).toEqual(["Ana"]);
  });

  it("run the next change after one fails", async () => {
    const store = createStore([NAMES]);
    const failed = store.change(() => Promise.reject(new Error("disk full")));
    const next = store.change(async (writer) => {
      await writer.write(NAMES, [...(await writer.read(NAMES)), "Ana"]);
      return "saved";
    });
    await expect(failed).rejects.toThrow("disk full");
    expect(await next).toBe("saved");
  });
});
