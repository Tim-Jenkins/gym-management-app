import { beforeEach, describe, expect, it } from "vitest";
import { studioDate } from "@/features/members";
import { parseWallClock, toWallClock } from "@/lib/studio-time";
import { demoClassTypes, demoLastDays, demoMembers, demoSessionSoon, demoSessions, isEmptyGym } from "./model";
import { studioInTimeZone, setStudioTimeZone } from "@/lib/studio-time-zone-for-tests";

studioInTimeZone("UTC");

const now = new Date(Date.UTC(2026, 11, 16, 9, 30));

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
    expect(lastStart).toBeLessThanOrEqual(new Date(Date.UTC(2026, 11, 31)).getTime());
  });

  it("only uses demo class types", () => {
    const names = new Set(demoClassTypes.map((classType) => classType.name));
    expect(sessions.every((session) => names.has(session.classTypeName))).toBe(true);
  });

  it("starts tomorrow even late at night", () => {
    const lateNight = new Date(Date.UTC(2026, 11, 16, 23, 59));
    const first = demoSessions(lateNight)[0];
    expect(first && studioDate(first.startsAt)).toBe("2026-12-17");
  });
});

describe("demoSessionSoon", () => {
  it("starts on a quarter hour between two hours and two and a quarter hours after the load, inside the 12-hour cutoff", () => {
    for (const loadedAt of [now, new Date(Date.UTC(2026, 11, 16, 23, 59)), new Date(Date.UTC(2026, 11, 16, 0, 0))]) {
      const lead = demoSessionSoon(loadedAt).startsAt.getTime() - loadedAt.getTime();
      expect(lead).toBeGreaterThanOrEqual(2 * 3_600_000);
      expect(lead).toBeLessThanOrEqual(2.25 * 3_600_000);
      expect(Number(toWallClock(demoSessionSoon(loadedAt).startsAt).slice(-2)) % 15).toBe(0);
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

function calendarDaysFrom(date: string, days: number): string {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

const membershipStartsInDays: Record<string, number | null> = {
  "Amara Okafor": -300,
  "Ben Hartley": -45,
  "Chloe Nguyen": -120,
  "Dev Patel": -20,
  "Elena Rossi": null,
  "Finn O'Connor": -7,
  "Grace Kim": -180,
  "Hugo Almeida": 5,
  "Isla MacLeod": null,
  "Jonah Weiss": -60,
  "Kemi Adeyemi": 10,
  "Leo Fischer": -2,
};

describe.each([
  { zone: "Australia/Melbourne", clocksChange: ["2026-10-04", "2027-04-04"] },
  { zone: "America/Los_Angeles", clocksChange: ["2026-11-01", "2027-03-14"] },
])("demo dates loaded in a studio in $zone around a daylight-saving change", ({ zone, clocksChange }) => {
  beforeEach(() => {
    setStudioTimeZone(zone);
  });

  const loads = clocksChange.flatMap((changeDay) =>
    [-1, 0, 1].flatMap((dayOffset) => ["00:30", "23:30"].map((time) => ({ today: calendarDaysFrom(changeDay, dayOffset), time }))),
  );

  it.each(loads)("are whole calendar days from $today when loaded at $time", ({ today, time }) => {
    const now = parseWallClock(`${today}T${time}`) ?? new Date(Number.NaN);
    expect(studioDate(now)).toBe(today);
    const startsOn = Object.fromEntries(demoMembers(now).map((member) => [member.name, member.membership?.startsOn ?? null]));
    expect(startsOn).toEqual(
      Object.fromEntries(Object.entries(membershipStartsInDays).map(([name, days]) => [name, days === null ? null : calendarDaysFrom(today, days)])),
    );
    expect(demoLastDays(now)).toEqual([{ email: "ben.hartley@example.com", lastDay: calendarDaysFrom(today, 7) }]);
  });
});

describe("Ben Hartley's last day in Melbourne", () => {
  beforeEach(() => {
    setStudioTimeZone("Australia/Melbourne");
  });

  it("is a week after a load at 00:30 the day before the clocks go back, though that week is 169 hours long", () => {
    expect(demoLastDays(new Date("2027-04-02T13:30:00.000Z"))).toEqual([{ email: "ben.hartley@example.com", lastDay: "2027-04-10" }]);
  });
});
