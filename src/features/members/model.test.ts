import { describe, expect, it } from "vitest";
import {
  hasActiveMembership,
  Member,
  memberCountLabel,
  membershipStatus,
  parseNewMember,
  sortByNewest,
  StoredMember,
} from "./model";

const ada = {
  id: "6f1c1f2e-8a5b-4c1d-9e2f-0a1b2c3d4e5f",
  name: "Ada Lovelace",
  email: "ada@example.com",
  joinedAt: "2026-03-10T15:30:00.000Z",
};

describe("parseNewMember", () => {
  it("normalises a member with a membership and its start date", () => {
    const result = parseNewMember({ name: "  Ada Lovelace ", email: "ADA@Example.com", plan: "annual", startsOn: "2027-01-01" });
    expect(result).toEqual({
      ok: true,
      value: { name: "Ada Lovelace", email: "ada@example.com", membership: { plan: "annual", startsOn: "2027-01-01" } },
    });
  });

  it("accepts a member with no membership and ignores the start date", () => {
    const result = parseNewMember({ name: "Ada", email: "ada@example.com", plan: "none", startsOn: "" });
    expect(result).toEqual({ ok: true, value: { name: "Ada", email: "ada@example.com", membership: null } });
  });

  it("asks for a start date when a membership has none", () => {
    expect(parseNewMember({ name: "Ada", email: "ada@example.com", plan: "monthly", startsOn: "" })).toEqual({
      ok: false,
      fieldErrors: { startsOn: "Enter the membership start date" },
    });
    expect(parseNewMember({ name: "Ada", email: "ada@example.com", plan: "monthly", startsOn: null }).ok).toBe(false);
    expect(parseNewMember({ name: "Ada", email: "ada@example.com", plan: "monthly", startsOn: "2027-02-30" }).ok).toBe(false);
  });

  it("reports one message per invalid field", () => {
    const result = parseNewMember({ name: "", email: "not-an-email", plan: "weekly", startsOn: "" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.fieldErrors).sort()).toEqual(["email", "name", "plan"]);
    expect(result.fieldErrors.email).toBe("Enter a valid email address");
  });

  it("reports a missing start date alongside other invalid fields", () => {
    const result = parseNewMember({ name: "", email: "ada@example.com", plan: "annual", startsOn: "" });
    expect(result).toEqual({
      ok: false,
      fieldErrors: { name: "Enter the member's name", startsOn: "Enter the membership start date" },
    });
  });

  it("accepts a 120-character name and explains why a longer one is rejected", () => {
    expect(parseNewMember({ name: "A".repeat(120), email: "a@example.com", plan: "none" }).ok).toBe(true);
    const result = parseNewMember({ name: "A".repeat(121), email: "a@example.com", plan: "none" });
    expect(result).toEqual({ ok: false, fieldErrors: { name: "Keep the name to 120 characters or fewer" } });
  });
});

describe("StoredMember", () => {
  it("loads a member stored before start dates as active from the day they joined", () => {
    const member = StoredMember.parse({ ...ada, plan: "monthly" });
    expect(member.membership).toEqual({ plan: "monthly", startsOn: "2026-03-10" });
    expect(hasActiveMembership(member, new Date("2026-03-09T23:59:59.999Z"))).toBe(false);
    expect(hasActiveMembership(member, new Date("2026-03-10T00:00:00.000Z"))).toBe(true);
  });

  it("loads members with and without a membership unchanged", () => {
    const withMembership = { ...ada, membership: { plan: "annual", startsOn: "2027-01-01" } };
    expect(StoredMember.parse(withMembership)).toEqual(withMembership);
    expect(StoredMember.parse({ ...ada, membership: null })).toEqual({ ...ada, membership: null });
  });

  it("rejects a record with neither a membership field nor a legacy plan", () => {
    expect(StoredMember.safeParse(ada).success).toBe(false);
  });
});

describe("hasActiveMembership", () => {
  const member = Member.parse({ ...ada, membership: { plan: "monthly", startsOn: "2027-01-01" } });

  it("is inactive before the start date and active from the first moment of it", () => {
    expect(hasActiveMembership(member, new Date("2026-12-31T23:59:59.999Z"))).toBe(false);
    expect(hasActiveMembership(member, new Date("2027-01-01T00:00:00.000Z"))).toBe(true);
    expect(hasActiveMembership(member, new Date("2028-06-01T12:00:00.000Z"))).toBe(true);
  });

  it("is never active for a member with no membership", () => {
    expect(hasActiveMembership(Member.parse({ ...ada, membership: null }), new Date("2030-01-01T00:00:00.000Z"))).toBe(false);
  });
});

describe("membershipStatus", () => {
  it("shows when a future membership starts, then that it is active", () => {
    const member = Member.parse({ ...ada, membership: { plan: "annual", startsOn: "2027-01-01" } });
    expect(membershipStatus(member, new Date("2026-12-31T12:00:00.000Z"))).toBe("Starts 1 Jan 2027");
    expect(membershipStatus(member, new Date("2027-01-01T12:00:00.000Z"))).toBe("Active");
  });

  it("says when a member has no membership", () => {
    expect(membershipStatus(Member.parse({ ...ada, membership: null }), new Date())).toBe("No membership");
  });
});

describe("sortByNewest", () => {
  it("puts the most recent member first", () => {
    const older = Member.parse({ ...ada, name: "Older", joinedAt: "2026-01-01T00:00:00.000Z", membership: null });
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
