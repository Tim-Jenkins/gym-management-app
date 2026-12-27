import { z } from "zod";

export const STUDIO_TIME_ZONE_SETTING = "STUDIO_TIME_ZONE";

const WALL_CLOCK = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;
const CALENDAR_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function isTimeZone(zone: string): boolean {
  try {
    return new Intl.DateTimeFormat("en-GB", { timeZone: zone }).resolvedOptions().timeZone.length > 0;
  } catch {
    return false;
  }
}

export const StudioTimeZone = z
  .string({ error: `Set ${STUDIO_TIME_ZONE_SETTING} to the studio's IANA time zone, such as Australia/Melbourne` })
  .trim()
  .refine(isTimeZone, { error: `${STUDIO_TIME_ZONE_SETTING} must be an IANA time zone, such as Australia/Melbourne` });

const checkedZones = new Map<string, string>();

export function studioTimeZone(): string {
  const setting = process.env[STUDIO_TIME_ZONE_SETTING];
  const known = setting === undefined ? undefined : checkedZones.get(setting);
  if (known !== undefined) return known;
  const parsed = StudioTimeZone.safeParse(setting);
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? `${STUDIO_TIME_ZONE_SETTING} is not a valid time zone`);
  if (setting !== undefined) checkedZones.set(setting, parsed.data);
  return parsed.data;
}

export function formatInStudio(at: Date, options: Omit<Intl.DateTimeFormatOptions, "timeZone">): string {
  return new Intl.DateTimeFormat("en-GB", { ...options, timeZone: studioTimeZone() }).format(at);
}

type WallClockParts = { readonly year: string; readonly month: string; readonly day: string; readonly hour: string; readonly minute: string };

const partsFormats = new Map<string, Intl.DateTimeFormat>();

function partsFormat(zone: string): Intl.DateTimeFormat {
  const known = partsFormats.get(zone);
  if (known !== undefined) return known;
  const format = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  partsFormats.set(zone, format);
  return format;
}

function wallClockParts(at: Date, zone: string): WallClockParts {
  const parts = partsFormat(zone).formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((candidate) => candidate.type === type)?.value ?? "";
  return { year: part("year").padStart(4, "0"), month: part("month"), day: part("day"), hour: part("hour"), minute: part("minute") };
}

export function studioDate(at: Date): string {
  const { year, month, day } = wallClockParts(at, studioTimeZone());
  return `${year}-${month}-${day}`;
}

export function toWallClock(at: Date): string {
  const { year, month, day, hour, minute } = wallClockParts(at, studioTimeZone());
  return `${year}-${month}-${day}T${hour}:${minute}`;
}

function offsetFromUtc(epochMs: number, zone: string): number {
  const { year, month, day, hour, minute } = wallClockParts(new Date(epochMs), zone);
  const wholeMinute = Math.floor(epochMs / 60_000) * 60_000;
  return Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute)) - wholeMinute;
}

export function parseWallClock(text: string): Date | undefined {
  const match = WALL_CLOCK.exec(text.trim());
  if (match === null) return undefined;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  if (year === undefined || month === undefined || day === undefined || hour === undefined || minute === undefined) return undefined;
  const zone = studioTimeZone();
  const asIfUtc = Date.UTC(year, month - 1, day, hour, minute);
  const firstGuess = asIfUtc - offsetFromUtc(asIfUtc, zone);
  const date = new Date(asIfUtc - offsetFromUtc(firstGuess, zone));
  return toWallClock(date) === text.trim() ? date : undefined;
}

function calendarDateAsUtc(date: string): Date {
  const match = CALENDAR_DATE.exec(date);
  const [year = 0, month = 1, day = 1] = match === null ? [] : match.slice(1).map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

export function addCalendarDays(date: string, days: number): string {
  const start = calendarDateAsUtc(date);
  return new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + days)).toISOString().slice(0, 10);
}

export function weekdayOf(date: string): number {
  return calendarDateAsUtc(date).getUTCDay();
}
