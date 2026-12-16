import type { NewClassType } from "@/features/class-types";
import { type NewMember, utcDate } from "@/features/members";

const DAY_MS = 86_400_000;
const SCHEDULE_DAYS = 14;

export const demoClassTypes: readonly NewClassType[] = [
  { name: "Spin", defaultDurationMinutes: 45, defaultCapacity: 20 },
  { name: "Yoga", defaultDurationMinutes: 60, defaultCapacity: 15 },
  { name: "HIIT", defaultDurationMinutes: 30, defaultCapacity: 12 },
  { name: "Pilates", defaultDurationMinutes: 50, defaultCapacity: 10 },
  { name: "Boxing", defaultDurationMinutes: 60, defaultCapacity: 16 },
];

type DemoMemberSeed = {
  readonly name: string;
  readonly plan: "monthly" | "annual" | "none";
  readonly startsInDays: number;
};

const demoMemberSeeds: readonly DemoMemberSeed[] = [
  { name: "Amara Okafor", plan: "annual", startsInDays: -300 },
  { name: "Ben Hartley", plan: "monthly", startsInDays: -45 },
  { name: "Chloe Nguyen", plan: "monthly", startsInDays: -120 },
  { name: "Dev Patel", plan: "annual", startsInDays: -20 },
  { name: "Elena Rossi", plan: "none", startsInDays: 0 },
  { name: "Finn O'Connor", plan: "monthly", startsInDays: -7 },
  { name: "Grace Kim", plan: "annual", startsInDays: -180 },
  { name: "Hugo Almeida", plan: "monthly", startsInDays: 5 },
  { name: "Isla MacLeod", plan: "none", startsInDays: 0 },
  { name: "Jonah Weiss", plan: "monthly", startsInDays: -60 },
  { name: "Kemi Adeyemi", plan: "annual", startsInDays: 10 },
  { name: "Leo Fischer", plan: "monthly", startsInDays: -2 },
];

export type DemoSession = {
  readonly classTypeName: string;
  readonly startsAt: Date;
  readonly coach: string;
};

type WeeklySlot = {
  readonly weekday: number;
  readonly hour: number;
  readonly minute: number;
  readonly classTypeName: string;
  readonly coach: string;
};

const weeklyTimetable: readonly WeeklySlot[] = [
  { weekday: 1, hour: 7, minute: 0, classTypeName: "Spin", coach: "Sam Rivera" },
  { weekday: 1, hour: 18, minute: 30, classTypeName: "Yoga", coach: "Priya Shah" },
  { weekday: 2, hour: 12, minute: 15, classTypeName: "HIIT", coach: "Marcus Bell" },
  { weekday: 2, hour: 19, minute: 0, classTypeName: "Boxing", coach: "Marcus Bell" },
  { weekday: 3, hour: 7, minute: 0, classTypeName: "Spin", coach: "Sam Rivera" },
  { weekday: 3, hour: 18, minute: 0, classTypeName: "Pilates", coach: "Priya Shah" },
  { weekday: 4, hour: 12, minute: 15, classTypeName: "HIIT", coach: "Marcus Bell" },
  { weekday: 4, hour: 18, minute: 30, classTypeName: "Yoga", coach: "Priya Shah" },
  { weekday: 5, hour: 7, minute: 0, classTypeName: "Spin", coach: "Sam Rivera" },
  { weekday: 6, hour: 9, minute: 0, classTypeName: "Boxing", coach: "Marcus Bell" },
  { weekday: 6, hour: 10, minute: 30, classTypeName: "Yoga", coach: "Jo Turner" },
  { weekday: 0, hour: 10, minute: 0, classTypeName: "Pilates", coach: "Jo Turner" },
];

function emailFor(name: string): string {
  return `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@example.com`;
}

export function demoMembers(now: Date): NewMember[] {
  return demoMemberSeeds.map(({ name, plan, startsInDays }) => ({
    name,
    email: emailFor(name),
    membership: plan === "none" ? null : { plan, startsOn: utcDate(new Date(now.getTime() + startsInDays * DAY_MS)) },
  }));
}

export function demoSessions(now: Date): DemoSession[] {
  const sessions: DemoSession[] = [];
  for (let offset = 1; offset <= SCHEDULE_DAYS; offset += 1) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    for (const slot of weeklyTimetable.filter(({ weekday }) => weekday === day.getDay())) {
      sessions.push({
        classTypeName: slot.classTypeName,
        startsAt: new Date(day.getFullYear(), day.getMonth(), day.getDate(), slot.hour, slot.minute),
        coach: slot.coach,
      });
    }
  }
  return sessions;
}

export type GymContents = { readonly members: number; readonly classTypes: number; readonly sessions: number };

export function isEmptyGym(contents: GymContents): boolean {
  return contents.members === 0 && contents.classTypes === 0 && contents.sessions === 0;
}

export type LoadDemoDataResult =
  | { readonly status: "idle" }
  | { readonly status: "loaded"; readonly loaded: GymContents }
  | { readonly status: "refused"; readonly message: string };

export const notEmptyMessage = "The gym already has data, so demo data wasn't loaded.";
