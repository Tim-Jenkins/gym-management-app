import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../../..");

function zoneFromDevelopmentDefaults() {
  const line = readFileSync(path.join(ROOT, ".env.development"), "utf8")
    .split("\n")
    .find((candidate) => candidate.startsWith("STUDIO_TIME_ZONE="));
  return line?.slice("STUDIO_TIME_ZONE=".length).trim();
}

// The zone the app under test runs in: next dev takes STUDIO_TIME_ZONE from the environment, or else from .env.development.
export const STUDIO_TIME_ZONE = process.env.STUDIO_TIME_ZONE || zoneFromDevelopmentDefaults();
if (!STUDIO_TIME_ZONE) throw new Error("set STUDIO_TIME_ZONE, or keep a default in .env.development");

const parts = new Intl.DateTimeFormat("en-GB", {
  timeZone: STUDIO_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function pad(value) {
  return String(value).padStart(2, "0");
}

function partsOf(date) {
  const found = Object.fromEntries(parts.formatToParts(new Date(date)).map(({ type, value }) => [type, value]));
  return { year: found.year, month: found.month, day: found.day, hour: found.hour, minute: found.minute };
}

export function wallClock(date) {
  const { year, month, day, hour, minute } = partsOf(date);
  return `${year}-${month}-${day}T${hour}:${minute}`;
}

export function studioDate(date) {
  return wallClock(date).slice(0, 10);
}

export function clockTime(date) {
  return wallClock(date).slice(11);
}

export function isoDateInDays(days) {
  const [year, month, day] = studioDate(new Date()).split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

export function studioToday() {
  return isoDateInDays(0);
}

function offsetAt(epochMs) {
  const { year, month, day, hour, minute } = partsOf(new Date(epochMs));
  return Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute)) - Math.floor(epochMs / 60_000) * 60_000;
}

export function atStudioTime(isoDate, hours, minutes) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const asIfUtc = Date.UTC(year, month - 1, day, hours, minutes);
  const date = new Date(asIfUtc - offsetAt(asIfUtc - offsetAt(asIfUtc)));
  if (wallClock(date) !== `${isoDate}T${pad(hours)}:${pad(minutes)}`) throw new Error(`${isoDate} ${pad(hours)}:${pad(minutes)} doesn't exist in ${STUDIO_TIME_ZONE}`);
  return date;
}

export function daysFromNow(days, hours, minutes) {
  return atStudioTime(isoDateInDays(days), hours, minutes);
}

export async function expectServerInStudioTimeZone(baseUrl) {
  const health = await (await fetch(`${baseUrl}/api/health`)).json();
  if (health.studioTimeZone !== STUDIO_TIME_ZONE) throw new Error(`the app runs in ${health.studioTimeZone}, the journey expects ${STUDIO_TIME_ZONE}`);
}
