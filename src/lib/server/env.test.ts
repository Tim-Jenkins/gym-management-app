import "server-only";
import { describe, expect, it } from "vitest";
import { studioInTimeZone } from "@/lib/studio-time-zone-for-tests";
import { checkEnvAtStartup } from "./env";

studioInTimeZone("Australia/Melbourne");

describe("the settings checked when the app starts", () => {
  it("accept an IANA studio time zone", () => {
    expect(() => {
      checkEnvAtStartup();
    }).not.toThrow();
  });

  it.each([
    ["missing", undefined],
    ["not a time zone", "Mars/Olympus_Mons"],
  ])("stop the app when STUDIO_TIME_ZONE is %s, naming the setting", (_case, value) => {
    if (value === undefined) Reflect.deleteProperty(process.env, "STUDIO_TIME_ZONE");
    else process.env["STUDIO_TIME_ZONE"] = value;
    expect(() => {
      checkEnvAtStartup();
    }).toThrow(/STUDIO_TIME_ZONE/);
  });
});
