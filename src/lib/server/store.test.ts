import "server-only";
import { sql } from "drizzle-orm";
import { bigint, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { database } from "./database";
import { changeTogether, collection, createStore, databaseJoiningChanges, ForeignCollectionError, type Writer, WriteOutsideChangeError, WriteWithoutReadError } from "./store";
import { setUpTestDatabase } from "./test-database";

setUpTestDatabase();

const namesTable = pgTable("names", {
  seq: bigint("seq", { mode: "number" }).generatedAlwaysAsIdentity(),
  id: uuid("id").primaryKey(),
  name: text("name").notNull(),
});
const otherTable = pgTable("other", {
  seq: bigint("seq", { mode: "number" }).generatedAlwaysAsIdentity(),
  id: uuid("id").primaryKey(),
  name: text("name").notNull(),
});

const Name = z.object({ id: z.uuid(), name: z.string() });
type Name = z.infer<typeof Name>;
const asName = { toRow: (item: Name) => item, fromRow: ({ id, name }: { readonly id: string; readonly name: string }) => ({ id, name }) };

const NAMES = collection(namesTable, Name, asName);
const OTHER = collection(otherTable, Name, asName);

beforeAll(async () => {
  for (const table of ["names", "other"]) {
    await database().execute(sql`create table ${sql.identifier(table)} (seq bigint generated always as identity, id uuid primary key, name text not null)`);
  }
});

function named(name: string): Name {
  return { id: crypto.randomUUID(), name };
}

function nextTick(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

function adder(store: ReturnType<typeof createStore>) {
  return (name: string) =>
    store.change(async (writer) => {
      const names = await writer.read(NAMES);
      await nextTick();
      await writer.write(NAMES, [...names, named(name)]);
    });
}

async function storedNames(): Promise<string[]> {
  return (await createStore([NAMES]).read(NAMES)).map(({ name }) => name);
}

describe("a store's changes", () => {
  it("keep every write when changes overlap", async () => {
    const add = adder(createStore([NAMES]));
    await Promise.all(["Ana", "Ben", "Cy", "Dee", "Eve"].map(add));
    expect((await storedNames()).sort()).toEqual(["Ana", "Ben", "Cy", "Dee", "Eve"]);
  });

  it("keep every write when two stores own the same collection", async () => {
    const first = adder(createStore([NAMES]));
    const second = adder(createStore([NAMES, OTHER]));
    await Promise.all([first("Ana"), second("Ben"), first("Cy"), second("Dee")]);
    expect((await storedNames()).sort()).toEqual(["Ana", "Ben", "Cy", "Dee"]);
  });

  it("keep every write when twenty changes overlap on separate connections", async () => {
    const add = adder(createStore([NAMES]));
    const everyone = Array.from({ length: 20 }, (_, index) => `Member ${String(index).padStart(2, "0")}`);
    await Promise.all(everyone.map(add));
    expect((await storedNames()).sort()).toEqual(everyone);
  });

  it("keep every edit when overlapping changes edit the same item", async () => {
    const store = createStore([NAMES]);
    await adder(store)("");
    const appendLetter = (letter: string) =>
      store.change(async (writer) => {
        const [only, ...rest] = await writer.read(NAMES);
        if (only === undefined) throw new Error("the item is missing");
        await nextTick();
        await writer.write(NAMES, [{ ...only, name: only.name + letter }, ...rest]);
      });
    const letters = ["a", "b", "c", "d", "e", "f", "g", "h"];
    await Promise.all(letters.map(appendLetter));
    const [stored, ...others] = await storedNames();
    expect(others).toEqual([]);
    expect(stored).toHaveLength(letters.length);
    expect(letters.filter((letter) => !stored?.includes(letter))).toEqual([]);
  });

  it("read back in the order items were added", async () => {
    const add = adder(createStore([NAMES]));
    for (const name of ["Cy", "Ana", "Ben"]) await add(name);
    expect(await storedNames()).toEqual(["Cy", "Ana", "Ben"]);
  });

  it("save edits and removals, not only additions", async () => {
    const store = createStore([NAMES]);
    await adder(store)("Ana");
    await adder(store)("Ben");
    await store.change(async (writer) => {
      const names = await writer.read(NAMES);
      await writer.write(
        NAMES,
        names.filter(({ name }) => name !== "Ben").map((item) => ({ ...item, name: `${item.name} Lovelace` })),
      );
    });
    expect(await storedNames()).toEqual(["Ana Lovelace"]);
  });

  it("refuse a write to a collection the store doesn't own", async () => {
    const write = createStore([OTHER]).change(async (writer) => {
      const names = await writer.read(NAMES);
      await writer.write(NAMES, [...names, named("Ana")]);
    });
    await expect(write).rejects.toBeInstanceOf(ForeignCollectionError);
  });

  it("refuse a write that wasn't read in the same change", async () => {
    const store = createStore([NAMES]);
    const readBefore = await store.read(NAMES);
    await expect(store.change((writer) => writer.write(NAMES, [...readBefore, named("Ana")]))).rejects.toBeInstanceOf(WriteWithoutReadError);
    expect(await storedNames()).toEqual([]);
  });

  it("refuse a write made with a writer whose change has finished", async () => {
    const store = createStore([NAMES]);
    let kept: Writer | undefined;
    await store.change(async (writer) => {
      kept = writer;
      await writer.write(NAMES, [...(await writer.read(NAMES)), named("Ana")]);
    });
    if (kept === undefined) throw new Error("the change never ran");
    await expect(kept.write(NAMES, [named("Ben")])).rejects.toBeInstanceOf(WriteOutsideChangeError);
    expect(await storedNames()).toEqual(["Ana"]);
  });

  it("run the next change after one fails", async () => {
    const store = createStore([NAMES]);
    const failed = store.change(() => Promise.reject(new Error("disk full")));
    const next = store.change(async (writer) => {
      await writer.write(NAMES, [...(await writer.read(NAMES)), named("Ana")]);
      return "saved";
    });
    await expect(failed).rejects.toThrow("disk full");
    expect(await next).toBe("saved");
  });

  it("keep nothing from a change that fails, including changes it made through another store", async () => {
    const names = createStore([NAMES]);
    const other = createStore([OTHER]);
    const failed = names.change(async (writer) => {
      await writer.write(NAMES, [...(await writer.read(NAMES)), named("Ana")]);
      await other.change(async (otherWriter) => {
        await otherWriter.write(OTHER, [...(await otherWriter.read(OTHER)), named("Ben")]);
      });
      throw new Error("disk full");
    });
    await expect(failed).rejects.toThrow("disk full");
    expect(await storedNames()).toEqual([]);
    expect(await other.read(OTHER)).toEqual([]);
  });

  it("keep nothing written through databaseJoiningChanges() outside transaction() when the change fails", async () => {
    const other = createStore([OTHER]);
    const failed = createStore([NAMES]).change(async () => {
      await databaseJoiningChanges().insert(otherTable).values(named("Ben"));
      throw new Error("disk full");
    });
    await expect(failed).rejects.toThrow("disk full");
    expect(await other.read(OTHER)).toEqual([]);
  });
});

describe("changes made together", () => {
  it("keep nothing from any store when one of them fails", async () => {
    const names = createStore([NAMES]);
    const other = createStore([OTHER]);
    const failed = changeTogether([namesTable, otherTable], async () => {
      await names.change(async (writer) => writer.write(NAMES, [...(await writer.read(NAMES)), named("Ana")]));
      await other.change(async (writer) => writer.write(OTHER, [...(await writer.read(OTHER)), named("Ben")]));
      throw new Error("disk full");
    });
    await expect(failed).rejects.toThrow("disk full");
    expect(await storedNames()).toEqual([]);
    expect(await other.read(OTHER)).toEqual([]);
  });

  it("run one at a time across connections, so each sees what the one before it wrote", async () => {
    const names = createStore([NAMES]);
    const addIfEmpty = (name: string) =>
      changeTogether([otherTable, namesTable], async () => {
        if ((await names.read(NAMES)).length > 0) return "refused";
        await nextTick();
        await names.change(async (writer) => writer.write(NAMES, [...(await writer.read(NAMES)), named(name)]));
        return "added";
      });
    const results = await Promise.all(["Ana", "Ben", "Cy", "Dee"].map(addIfEmpty));
    expect(results.filter((result) => result === "added")).toHaveLength(1);
    expect(await storedNames()).toHaveLength(1);
  });

  it("make a change to one of their tables wait until they finish", async () => {
    const names = createStore([NAMES]);
    const order: string[] = [];
    let release = () => {};
    const holding = new Promise<void>((resolve) => {
      release = resolve;
    });
    let locked = () => {};
    const isLocked = new Promise<void>((resolve) => {
      locked = resolve;
    });
    const together = changeTogether([namesTable], async () => {
      locked();
      await holding;
      order.push("together");
    });
    await isLocked;
    const added = adder(names)("Ana").then(() => order.push("added"));
    await new Promise((resolve) => setTimeout(resolve, 100));
    release();
    await Promise.all([together, added]);
    expect(order).toEqual(["together", "added"]);
  });
});
