import { describe, expect, it } from "vitest";
import { Member, memberCountLabel, parseNewMember, sortByNewest } from "./model";

describe("parseNewMember", () => {
  it("normalises a valid member", () => {
    const result = parseNewMember({ name: "  Ada Lovelace ", email: "ADA@Example.com", plan: "annual" });
    expect(result).toEqual({
      ok: true,
      value: { name: "Ada Lovelace", email: "ada@example.com", plan: "annual" },
    });
  });

  it("reports one message per invalid field", () => {
    const result = parseNewMember({ name: "", email: "not-an-email", plan: "weekly" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.fieldErrors).sort()).toEqual(["email", "name", "plan"]);
    expect(result.fieldErrors.email).toBe("Enter a valid email address");
  });

  it("accepts a 120-character name and explains why a longer one is rejected", () => {
    expect(parseNewMember({ name: "A".repeat(120), email: "a@example.com", plan: "monthly" }).ok).toBe(true);
    const result = parseNewMember({ name: "A".repeat(121), email: "a@example.com", plan: "monthly" });
    expect(result).toEqual({ ok: false, fieldErrors: { name: "Keep the name to 120 characters or fewer" } });
  });
});

describe("sortByNewest", () => {
  it("puts the most recent member first", () => {
    const older = Member.parse({
      id: "6f1c1f2e-8a5b-4c1d-9e2f-0a1b2c3d4e5f",
      name: "Older",
      email: "older@example.com",
      plan: "monthly",
      joinedAt: "2026-01-01T00:00:00.000Z",
    });
    const newer = Member.parse({ ...older, id: "7f1c1f2e-8a5b-4c1d-9e2f-0a1b2c3d4e5f", name: "Newer", joinedAt: "2026-02-01T00:00:00.000Z" });
    expect(sortByNewest([older, newer]).map((m) => m.name)).toEqual(["Newer", "Older"]);
  });
});

describe("memberCountLabel", () => {
  it("uses the singular for one member", () => {
    expect(memberCountLabel(1)).toBe("1 member");
  });

  it("uses the plural for more than one member", () => {
    expect(memberCountLabel(2)).toBe("2 members");
    expect(memberCountLabel(12)).toBe("12 members");
  });
});
