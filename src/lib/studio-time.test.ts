import { describe, expect, it } from "vitest";
import { addCalendarDays, formatInStudio, parseWallClock, studioDate, studioTimeZone, toWallClock, weekdayOf } from "./studio-time";
import { setStudioTimeZone, studioInTimeZone } from "./studio-time-zone-for-tests";

studioInTimeZone("UTC");

describe.each([
  { zone: "Australia/Melbourne", eveningAt: "2027-01-15T07:00:00.000Z" },
  { zone: "America/Los_Angeles", eveningAt: "2027-01-16T02:00:00.000Z" },
  { zone: "UTC", eveningAt: "2027-01-15T18:00:00.000Z" },
])("a studio in $zone, whatever the server's own time zone", ({ zone, eveningAt }) => {
  it("reads 18:00 entered on a form as 18:00 in the studio and shows it as 18:00", () => {
    setStudioTimeZone(zone);
    const at = parseWallClock("2027-01-15T18:00");
    expect(at?.toISOString()).toBe(eveningAt);
    expect(at && toWallClock(at)).toBe("2027-01-15T18:00");
    expect(at && formatInStudio(at, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })).toBe("18:00");
  });

  it("puts 00:30 and 23:30 in the studio on that calendar day", () => {
    setStudioTimeZone(zone);
    for (const time of ["00:30", "23:30"]) {
      const at = parseWallClock(`2027-01-15T${time}`);
      expect(at && studioDate(at)).toBe("2027-01-15");
    }
  });
});

describe("wall-clock times around a daylight-saving change", () => {
  it("refuses a time the clocks skip in the studio", () => {
    setStudioTimeZone("Australia/Melbourne");
    expect(parseWallClock("2026-10-04T02:30")).toBeUndefined();
    expect(parseWallClock("2026-10-04T03:30")?.toISOString()).toBe("2026-10-03T16:30:00.000Z");
  });

  it("reads a time on either side of the change with that side's offset", () => {
    setStudioTimeZone("America/Los_Angeles");
    expect(parseWallClock("2027-03-13T18:00")?.toISOString()).toBe("2027-03-14T02:00:00.000Z");
    expect(parseWallClock("2027-03-14T18:00")?.toISOString()).toBe("2027-03-15T01:00:00.000Z");
  });
});

describe("calendar dates in the studio", () => {
  it("count whole days across a month end and a daylight-saving change", () => {
    expect(addCalendarDays("2027-04-03", 1)).toBe("2027-04-04");
    expect(addCalendarDays("2027-01-31", 1)).toBe("2027-02-01");
    expect(addCalendarDays("2027-03-01", -1)).toBe("2027-02-28");
  });

  it("know their weekday", () => {
    expect(weekdayOf("2027-01-17")).toBe(0);
    expect(weekdayOf("2027-01-15")).toBe(5);
  });
});

describe("the studio time zone setting", () => {
  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["not a time zone", "Melbourne"],
  ])("refuses to work out a date when %s, naming the setting", (_case, value) => {
    if (value === undefined) Reflect.deleteProperty(process.env, "STUDIO_TIME_ZONE");
    else process.env["STUDIO_TIME_ZONE"] = value;
    expect(() => studioTimeZone()).toThrow(/STUDIO_TIME_ZONE/);
    expect(() => studioDate(new Date())).toThrow(/STUDIO_TIME_ZONE/);
  });
});
