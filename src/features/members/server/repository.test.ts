import "server-only";
import { setUpTestDatabase } from "@/lib/server/test-database";
import { describe, expect, it } from "vitest";
import { addMember, listMembers } from "./repository";

setUpTestDatabase();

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
