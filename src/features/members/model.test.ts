import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  currentMembership,
  formatStudioDate,
  hasActiveMembership,
  Member,
  memberCountLabel,
  membershipStatus,
  membershipChangeRefusalMessage,
  parseMembershipStart,
  parseNewMember,
  setLastDay,
  sortByNewest,
  startMembership,
  StoredMember,
  studioDate,
  switchPlan,
} from "./model";

const processTimeZone = process.env["TZ"];

function useStudioTimeZone(zone: string) {
  process.env["TZ"] = zone;
}

beforeEach(() => {
  useStudioTimeZone("UTC");
});

afterEach(() => {
  if (processTimeZone === undefined) delete process.env["TZ"];
  else process.env["TZ"] = processTimeZone;
});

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
    expect(member.membership).toEqual({ plan: "monthly", startsOn: "2026-03-10", lastDay: null });
    expect(hasActiveMembership(member, new Date("2026-03-09T23:59:59.999Z"))).toBe(false);
    expect(hasActiveMembership(member, new Date("2026-03-10T00:00:00.000Z"))).toBe(true);
  });

  it("loads a membership stored before last days as having none", () => {
    const stored = { ...ada, membership: { plan: "annual", startsOn: "2027-01-01" } };
    expect(StoredMember.parse(stored).membership).toEqual({ plan: "annual", startsOn: "2027-01-01", lastDay: null });
  });

  it("loads members with and without a membership unchanged", () => {
    const withMembership = { ...ada, membership: { plan: "annual", startsOn: "2027-01-01", lastDay: "2027-06-30" } };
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

describe("hasActiveMembership with a last day", () => {
  const member = Member.parse({ ...ada, membership: { plan: "monthly", startsOn: "2027-01-01", lastDay: "2027-01-31" } });

  it("covers the whole last day and nothing after it", () => {
    expect(hasActiveMembership(member, new Date("2027-01-31T23:59:59.999Z"))).toBe(true);
    expect(hasActiveMembership(member, new Date("2027-02-01T00:00:00.000Z"))).toBe(false);
  });

  it("is current until the last day passes", () => {
    expect(currentMembership(member, "2027-01-31")).not.toBeNull();
    expect(currentMembership(member, "2027-02-01")).toBeNull();
  });
});

describe.each([
  {
    zone: "Australia/Melbourne",
    sessions: [
      { local: "2026-12-31 23:30", at: "2026-12-31T12:30:00.000Z", covered: false },
      { local: "2027-01-01 00:30", at: "2026-12-31T13:30:00.000Z", covered: true },
      { local: "2027-01-01 23:30", at: "2027-01-01T12:30:00.000Z", covered: true },
      { local: "2027-01-31 00:30", at: "2027-01-30T13:30:00.000Z", covered: true },
      { local: "2027-01-31 23:30", at: "2027-01-31T12:30:00.000Z", covered: true },
      { local: "2027-02-01 00:30", at: "2027-01-31T13:30:00.000Z", covered: false },
    ],
  },
  {
    zone: "America/Los_Angeles",
    sessions: [
      { local: "2026-12-31 23:30", at: "2027-01-01T07:30:00.000Z", covered: false },
      { local: "2027-01-01 00:30", at: "2027-01-01T08:30:00.000Z", covered: true },
      { local: "2027-01-01 23:30", at: "2027-01-02T07:30:00.000Z", covered: true },
      { local: "2027-01-31 00:30", at: "2027-01-31T08:30:00.000Z", covered: true },
      { local: "2027-01-31 23:30", at: "2027-02-01T07:30:00.000Z", covered: true },
      { local: "2027-02-01 00:30", at: "2027-02-01T08:30:00.000Z", covered: false },
    ],
  },
  {
    zone: "UTC",
    sessions: [
      { local: "2026-12-31 23:30", at: "2026-12-31T23:30:00.000Z", covered: false },
      { local: "2027-01-01 00:30", at: "2027-01-01T00:30:00.000Z", covered: true },
      { local: "2027-01-01 23:30", at: "2027-01-01T23:30:00.000Z", covered: true },
      { local: "2027-01-31 00:30", at: "2027-01-31T00:30:00.000Z", covered: true },
      { local: "2027-01-31 23:30", at: "2027-01-31T23:30:00.000Z", covered: true },
      { local: "2027-02-01 00:30", at: "2027-02-01T00:30:00.000Z", covered: false },
    ],
  },
])("a membership from 1 Jan to 31 Jan in a studio in $zone", ({ zone, sessions }) => {
  const member = Member.parse({ ...ada, membership: { plan: "monthly", startsOn: "2027-01-01", lastDay: "2027-01-31" } });

  beforeEach(() => {
    useStudioTimeZone(zone);
  });

  it.each(sessions)("covers a session at $local local time: $covered", ({ local, at, covered }) => {
    expect(studioDate(new Date(at))).toBe(local.slice(0, 10));
    expect(hasActiveMembership(member, new Date(at))).toBe(covered);
  });

  it("is active until the end of the last day in the studio and has ended from the first minute after it", () => {
    const lastMinute = sessions.find((session) => session.local === "2027-01-31 23:30");
    const dayAfter = sessions.find((session) => session.local === "2027-02-01 00:30");
    expect(lastMinute && membershipStatus(member, new Date(lastMinute.at))).toBe("Active until 31 Jan 2027");
    expect(dayAfter && membershipStatus(member, new Date(dayAfter.at))).toBe("Ended 31 Jan 2027");
  });
});

describe.each([
  {
    zone: "Australia/Melbourne",
    moments: [
      { local: "2027-01-01 00:30", at: "2026-12-31T13:30:00.000Z", shown: "1 Jan 2027" },
      { local: "2027-01-01 23:30", at: "2027-01-01T12:30:00.000Z", shown: "1 Jan 2027" },
    ],
  },
  {
    zone: "America/Los_Angeles",
    moments: [
      { local: "2027-01-01 00:30", at: "2027-01-01T08:30:00.000Z", shown: "1 Jan 2027" },
      { local: "2027-01-01 23:30", at: "2027-01-02T07:30:00.000Z", shown: "1 Jan 2027" },
    ],
  },
  {
    zone: "UTC",
    moments: [
      { local: "2027-01-01 00:30", at: "2027-01-01T00:30:00.000Z", shown: "1 Jan 2027" },
      { local: "2027-01-01 23:30", at: "2027-01-01T23:30:00.000Z", shown: "1 Jan 2027" },
    ],
  },
])("a member who joins or buys a pack in a studio in $zone", ({ zone, moments }) => {
  beforeEach(() => {
    useStudioTimeZone(zone);
  });

  it.each(moments)("at $local local time is shown on the studio's date, $shown", ({ local, at, shown }) => {
    expect(studioDate(new Date(at))).toBe(local.slice(0, 10));
    expect(formatStudioDate(new Date(at))).toBe(shown);
  });
});

describe("membershipStatus", () => {
  it("shows the last day while active, then that the membership ended", () => {
    const member = Member.parse({ ...ada, membership: { plan: "annual", startsOn: "2027-01-01", lastDay: "2027-01-31" } });
    expect(membershipStatus(member, new Date("2027-01-31T12:00:00.000Z"))).toBe("Active until 31 Jan 2027");
    expect(membershipStatus(member, new Date("2027-02-01T12:00:00.000Z"))).toBe("Ended 31 Jan 2027");
  });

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

const TODAY = "2027-03-10";
const member = (membership: unknown) => Member.parse({ ...ada, membership });

describe("startMembership", () => {
  it("starts a membership today or later for a member with none", () => {
    const result = startMembership(member(null), { plan: "annual", startsOn: TODAY }, TODAY);
    expect(result.ok && result.member.membership).toEqual({ plan: "annual", startsOn: TODAY, lastDay: null });
  });

  it("refuses a start date before today", () => {
    expect(startMembership(member(null), { plan: "annual", startsOn: "2027-03-09" }, TODAY)).toEqual({ ok: false, reason: "before-today" });
  });

  it("refuses while a membership is current, even one ending later", () => {
    const ending = member({ plan: "monthly", startsOn: "2027-01-01", lastDay: TODAY });
    expect(startMembership(ending, { plan: "annual", startsOn: TODAY }, TODAY)).toEqual({ ok: false, reason: "has-membership" });
  });

  it("replaces a membership whose last day has passed", () => {
    const ended = member({ plan: "monthly", startsOn: "2027-01-01", lastDay: "2027-03-09" });
    const result = startMembership(ended, { plan: "monthly", startsOn: TODAY }, TODAY);
    expect(result.ok && result.member.membership).toEqual({ plan: "monthly", startsOn: TODAY, lastDay: null });
  });
});

describe("switchPlan", () => {
  it("changes only the plan, keeping the start date and last day", () => {
    const result = switchPlan(member({ plan: "monthly", startsOn: "2027-01-01", lastDay: "2027-04-01" }), "annual", TODAY);
    expect(result.ok && result.member.membership).toEqual({ plan: "annual", startsOn: "2027-01-01", lastDay: "2027-04-01" });
  });

  it("refuses with no current membership or the same plan", () => {
    expect(switchPlan(member(null), "annual", TODAY)).toEqual({ ok: false, reason: "no-membership" });
    expect(switchPlan(member({ plan: "monthly", startsOn: "2027-01-01", lastDay: "2027-03-09" }), "annual", TODAY)).toEqual({ ok: false, reason: "no-membership" });
    expect(switchPlan(member({ plan: "annual", startsOn: "2027-01-01" }), "annual", TODAY)).toEqual({ ok: false, reason: "same-plan" });
  });
});

describe("setLastDay", () => {
  const open = member({ plan: "monthly", startsOn: "2027-01-01" });

  it("sets a last day today or later, then moves or removes it", () => {
    const ended = setLastDay(open, TODAY, TODAY);
    expect(ended.ok && ended.member.membership?.lastDay).toBe(TODAY);
    if (!ended.ok) return;
    const moved = setLastDay(ended.member, "2027-05-01", TODAY);
    expect(moved.ok && moved.member.membership?.lastDay).toBe("2027-05-01");
    const removed = setLastDay(ended.member, null, TODAY);
    expect(removed.ok && removed.member.membership?.lastDay).toBeNull();
  });

  it("refuses a day before today or before the membership starts", () => {
    expect(setLastDay(open, "2027-03-09", TODAY)).toEqual({ ok: false, reason: "before-today" });
    expect(setLastDay(member({ plan: "monthly", startsOn: "2027-04-01" }), "2027-03-20", TODAY)).toEqual({ ok: false, reason: "before-start" });
  });

  it("can't change a last day that has passed, or a missing membership", () => {
    expect(setLastDay(member({ plan: "monthly", startsOn: "2027-01-01", lastDay: "2027-03-09" }), null, TODAY)).toEqual({ ok: false, reason: "no-membership" });
    expect(setLastDay(member(null), TODAY, TODAY)).toEqual({ ok: false, reason: "no-membership" });
  });

  it("explains a start-date refusal with the start date", () => {
    expect(membershipChangeRefusalMessage("before-start", member({ plan: "monthly", startsOn: "2027-04-01" }))).toBe(
      "The last day can't be before the membership starts on 1 Apr 2027.",
    );
  });
});

describe("parseMembershipStart", () => {
  it("accepts a plan and a start date", () => {
    expect(parseMembershipStart({ plan: "monthly", startsOn: TODAY })).toEqual({ ok: true, value: { plan: "monthly", startsOn: TODAY } });
  });

  it("reports a missing plan and start date", () => {
    expect(parseMembershipStart({ plan: "none", startsOn: "" })).toEqual({
      ok: false,
      fieldErrors: { plan: "Choose monthly or annual", startsOn: "Enter the membership start date" },
    });
  });
});
