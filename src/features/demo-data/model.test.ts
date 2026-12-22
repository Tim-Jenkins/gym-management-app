import { describe, expect, it } from "vitest";
import { studioDate } from "@/features/members";
import { demoClassTypes, demoMembers, demoSessionSoon, demoSessions, isEmptyGym } from "./model";

const now = new Date(2026, 11, 16, 9, 30);

describe("demoMembers", () => {
  it("gives every member a unique email at the reserved example.com domain", () => {
    const emails = demoMembers(now).map((member) => member.email);
    expect(new Set(emails).size).toBe(emails.length);
    expect(emails.every((email) => email.endsWith("@example.com"))).toBe(true);
  });

  it("mixes monthly, annual, no membership and a membership that hasn't started yet", () => {
    const members = demoMembers(now);
    const today = studioDate(now);
    expect(members.some((member) => member.membership === null)).toBe(true);
    expect(members.some((member) => member.membership?.plan === "monthly")).toBe(true);
    expect(members.some((member) => member.membership?.plan === "annual")).toBe(true);
    expect(members.some((member) => member.membership !== null && member.membership.startsOn > today)).toBe(true);
  });
});

describe("demoSessions", () => {
  const sessions = demoSessions(now);

  it("schedules two weeks of sessions, all after now", () => {
    expect(sessions.length).toBeGreaterThanOrEqual(20);
    expect(sessions.every((session) => session.startsAt > now)).toBe(true);
    const lastStart = Math.max(...sessions.map((session) => session.startsAt.getTime()));
    expect(lastStart).toBeLessThanOrEqual(new Date(2026, 11, 31).getTime());
  });

  it("only uses demo class types", () => {
    const names = new Set(demoClassTypes.map((classType) => classType.name));
    expect(sessions.every((session) => names.has(session.classTypeName))).toBe(true);
  });

  it("starts tomorrow even late at night", () => {
    const lateNight = new Date(2026, 11, 16, 23, 59);
    const first = demoSessions(lateNight)[0];
    expect(first?.startsAt.getDate()).toBe(17);
  });
});

describe("demoSessionSoon", () => {
  it("starts on a quarter hour between two hours and two and a quarter hours after the load, inside the 12-hour cutoff", () => {
    for (const loadedAt of [now, new Date(2026, 11, 16, 23, 59), new Date(2026, 11, 16, 0, 0)]) {
      const lead = demoSessionSoon(loadedAt).startsAt.getTime() - loadedAt.getTime();
      expect(lead).toBeGreaterThanOrEqual(2 * 3_600_000);
      expect(lead).toBeLessThanOrEqual(2.25 * 3_600_000);
      expect(demoSessionSoon(loadedAt).startsAt.getMinutes() % 15).toBe(0);
    }
  });
});

describe("isEmptyGym", () => {
  it("is empty only with no members, class types or sessions", () => {
    expect(isEmptyGym({ members: 0, classTypes: 0, sessions: 0 })).toBe(true);
    expect(isEmptyGym({ members: 1, classTypes: 0, sessions: 0 })).toBe(false);
    expect(isEmptyGym({ members: 0, classTypes: 1, sessions: 0 })).toBe(false);
    expect(isEmptyGym({ members: 0, classTypes: 0, sessions: 1 })).toBe(false);
  });
});
