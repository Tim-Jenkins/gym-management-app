import "server-only";
import { setUpTestDatabase } from "@/lib/server/test-database";
import { describe, expect, it } from "vitest";
import { addClassType, listClassTypes } from "./repository";

setUpTestDatabase();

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
