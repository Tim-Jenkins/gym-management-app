import { afterEach, beforeEach } from "vitest";
import { STUDIO_TIME_ZONE_SETTING } from "./studio-time";

const FAR_FROM_ANY_STUDIO = "Pacific/Kiritimati";
const ALSO_FAR = "Pacific/Pago_Pago";
const before = { studio: process.env[STUDIO_TIME_ZONE_SETTING], process: process.env["TZ"] };

function restore(name: string, value: string | undefined): void {
  if (value === undefined) Reflect.deleteProperty(process.env, name);
  else process.env[name] = value;
}

export function setStudioTimeZone(zone: string): void {
  process.env[STUDIO_TIME_ZONE_SETTING] = zone;
  process.env["TZ"] = zone === FAR_FROM_ANY_STUDIO ? ALSO_FAR : FAR_FROM_ANY_STUDIO;
}

export function studioInTimeZone(zone: string): void {
  setStudioTimeZone(zone);
  beforeEach(() => {
    setStudioTimeZone(zone);
  });
  afterEach(() => {
    restore(STUDIO_TIME_ZONE_SETTING, before.studio);
    restore("TZ", before.process);
  });
}
