import { type Booking, BookingId, type WaitlistEntry, WaitlistEntryId } from "@/features/bookings";
import { type ClassPack, ClassPackId } from "@/features/class-packs";
import type { ClassType, NewClassType } from "@/features/class-types";
import { hasActiveMembership, type Member, type NewMember, studioDate } from "@/features/members";
import { type Session, SessionId } from "@/features/sessions";
import { addCalendarDays, parseWallClock, weekdayOf } from "@/lib/studio-time";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const SCHEDULE_DAYS = 14;
const PAST_DAYS = 7;
const SOON_SESSION_LEAD_MS = 2 * HOUR_MS;
const QUARTER_HOUR_MS = 15 * MINUTE_MS;
const CUTOFF_MS = 12 * HOUR_MS;
const FULL_SESSION_LEAD_MS = 2 * DAY_MS;
const SOON_SESSION_BOOKINGS = 5;
const WAITLIST_LENGTH = 2;
const BOOK_EVERY_NTH = 4;

export const demoClassTypes: readonly NewClassType[] = [
  { name: "Spin", defaultDurationMinutes: 45, defaultCapacity: 20 },
  { name: "Yoga", defaultDurationMinutes: 60, defaultCapacity: 15 },
  { name: "HIIT", defaultDurationMinutes: 30, defaultCapacity: 12 },
  { name: "Pilates", defaultDurationMinutes: 50, defaultCapacity: 8 },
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

type DemoLastDaySeed = { readonly name: string; readonly inDays: number };

const demoLastDaySeeds: readonly DemoLastDaySeed[] = [{ name: "Ben Hartley", inDays: 7 }];

type DemoPackSeed = { readonly name: string; readonly credits: number; readonly creditsLeftUnbooked: number };

const demoPackSeeds: readonly DemoPackSeed[] = [
  { name: "Elena Rossi", credits: 20, creditsLeftUnbooked: 0 },
  { name: "Isla MacLeod", credits: 5, creditsLeftUnbooked: 1 },
  { name: "Hugo Almeida", credits: 10, creditsLeftUnbooked: 0 },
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

function twoDigits(value: number): string {
  return String(value).padStart(2, "0");
}

function emailFor(name: string): string {
  return `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@example.com`;
}

function studioDateInDays(now: Date, days: number): string {
  return addCalendarDays(studioDate(now), days);
}

export function demoMembers(now: Date): NewMember[] {
  return demoMemberSeeds.map(({ name, plan, startsInDays }) => ({
    name,
    email: emailFor(name),
    membership: plan === "none" ? null : { plan, startsOn: studioDateInDays(now, startsInDays) },
  }));
}

export function demoLastDays(now: Date): { readonly email: string; readonly lastDay: string }[] {
  return demoLastDaySeeds.map(({ name, inDays }) => ({ email: emailFor(name), lastDay: studioDateInDays(now, inDays) }));
}

export function demoSessions(now: Date): DemoSession[] {
  return timetableSessions(now, 1, SCHEDULE_DAYS);
}

export function demoSessionSoon(now: Date): DemoSession {
  const startsAt = new Date(Math.ceil((now.getTime() + SOON_SESSION_LEAD_MS) / QUARTER_HOUR_MS) * QUARTER_HOUR_MS);
  return { classTypeName: "HIIT", startsAt, coach: "Marcus Bell" };
}

function timetableSessions(now: Date, firstDay: number, lastDay: number): DemoSession[] {
  const sessions: DemoSession[] = [];
  for (let offset = firstDay; offset <= lastDay; offset += 1) {
    const day = studioDateInDays(now, offset);
    for (const slot of weeklyTimetable.filter(({ weekday }) => weekday === weekdayOf(day))) {
      const startsAt = parseWallClock(`${day}T${twoDigits(slot.hour)}:${twoDigits(slot.minute)}`);
      if (startsAt !== undefined) sessions.push({ classTypeName: slot.classTypeName, startsAt, coach: slot.coach });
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
  | { readonly status: "loaded"; readonly loaded: GymContents; readonly demoPassword: string }
  | { readonly status: "refused"; readonly message: string };

export const notEmptyMessage = "The gym already has data, so demo data wasn't loaded.";

export function demoEmailTakenMessage(email: string): string {
  return `An account already uses the demo member email ${email}, so demo data wasn't loaded.`;
}

export function sessionRecord(session: DemoSession, classType: ClassType, id: string, createdAt: Date): Session {
  return {
    id: SessionId.parse(id),
    classTypeId: classType.id,
    startsAt: session.startsAt.toISOString(),
    durationMinutes: classType.defaultDurationMinutes,
    coach: session.coach,
    capacity: classType.defaultCapacity,
    createdAt: createdAt.toISOString(),
    cancelledAt: null,
  };
}

export type DemoActivity = {
  readonly pastSessions: readonly Session[];
  readonly classPacks: readonly ClassPack[];
  readonly bookings: readonly Booking[];
  readonly waitlist: readonly WaitlistEntry[];
};

type SeededPack = { readonly pack: ClassPack; readonly creditsLeftUnbooked: number; creditsUsed: number };

type PastStatus = Booking["status"];

function pastStatus(memberIndex: number, sessionIndex: number): PastStatus {
  const turn = (memberIndex * 7 + sessionIndex) % 9;
  if (turn === 3) return "cancelled";
  if (turn === 6) return "late-cancelled";
  return "booked";
}

function startOf(session: Session): Date {
  return new Date(session.startsAt);
}

function before(at: Date, ms: number): string {
  return new Date(at.getTime() - ms).toISOString();
}

export function demoActivity({
  now,
  members,
  classTypes,
  upcomingSessions,
  newId,
}: {
  readonly now: Date;
  readonly members: readonly Member[];
  readonly classTypes: readonly ClassType[];
  readonly upcomingSessions: readonly Session[];
  readonly newId: () => string;
}): DemoActivity {
  const pastSessions = timetableSessions(now, -PAST_DAYS, -1).flatMap((session) => {
    const classType = classTypes.find(({ name }) => name === session.classTypeName);
    return classType === undefined ? [] : [sessionRecord(session, classType, newId(), new Date(now.getTime() - 4 * PAST_DAYS * DAY_MS))];
  });
  const packs: SeededPack[] = demoPackSeeds.flatMap(({ name, credits, creditsLeftUnbooked }) => {
    const member = members.find((candidate) => candidate.name === name);
    if (member === undefined) return [];
    const pack: ClassPack = { id: ClassPackId.parse(newId()), memberId: member.id, credits, creditsUsed: 0, soldAt: before(now, 5 * PAST_DAYS * DAY_MS) };
    return [{ pack, creditsLeftUnbooked, creditsUsed: 0 }];
  });
  const bookings: Booking[] = [];

  const bookableCredit = (member: Member) =>
    packs.find(({ pack, creditsLeftUnbooked, creditsUsed }) => pack.memberId === member.id && pack.credits - creditsUsed > creditsLeftUnbooked);
  const isEntitled = (member: Member, session: Session) => hasActiveMembership(member, startOf(session)) || bookableCredit(member) !== undefined;
  const bookedInto = (session: Session) => bookings.filter((booking) => booking.sessionId === session.id && booking.status === "booked").length;

  const book = (member: Member, session: Session, status: PastStatus): boolean => {
    if (bookings.some((booking) => booking.sessionId === session.id && booking.memberId === member.id)) return false;
    if (bookedInto(session) >= session.capacity) return false;
    const credit = hasActiveMembership(member, startOf(session)) ? undefined : bookableCredit(member);
    if (credit === undefined && !hasActiveMembership(member, startOf(session))) return false;
    if (credit !== undefined && status !== "cancelled") credit.creditsUsed += 1;
    const start = startOf(session);
    const past = start < now;
    bookings.push({
      id: BookingId.parse(newId()),
      sessionId: session.id,
      memberId: member.id,
      entitlement: credit === undefined ? { kind: "membership" } : { kind: "credit", packId: credit.pack.id },
      status,
      bookedAt: past ? before(start, 4 * DAY_MS) : before(now, 2 * DAY_MS),
      cancelledAt: status === "cancelled" ? before(start, DAY_MS) : status === "late-cancelled" ? before(start, 2 * HOUR_MS) : null,
    });
    return true;
  };

  const membershipFirst = (session: Session) =>
    [...members].sort((a, b) => Number(hasActiveMembership(b, startOf(session))) - Number(hasActiveMembership(a, startOf(session))));

  const fullSession = upcomingSessions
    .filter((session) => startOf(session).getTime() >= now.getTime() + FULL_SESSION_LEAD_MS)
    .reduce<Session | undefined>((smallest, session) => (smallest === undefined || session.capacity < smallest.capacity ? session : smallest), undefined);
  if (fullSession !== undefined) for (const member of membershipFirst(fullSession)) book(member, fullSession, "booked");

  const soonSession = upcomingSessions.find((session) => startOf(session) > now && startOf(session).getTime() < now.getTime() + CUTOFF_MS);
  if (soonSession !== undefined) {
    let booked = 0;
    for (const member of membershipFirst(soonSession)) if (booked < SOON_SESSION_BOOKINGS && book(member, soonSession, "booked")) booked += 1;
  }

  const everySession = [...pastSessions, ...upcomingSessions].sort((a, b) => startOf(a).getTime() - startOf(b).getTime());
  everySession.forEach((session, sessionIndex) => {
    if (session.id === fullSession?.id || session.id === soonSession?.id) return;
    members.forEach((member, memberIndex) => {
      if ((memberIndex + sessionIndex) % BOOK_EVERY_NTH !== 0) return;
      book(member, session, startOf(session) < now ? pastStatus(memberIndex, sessionIndex) : "booked");
    });
  });

  const waitlist: WaitlistEntry[] =
    fullSession === undefined || bookedInto(fullSession) < fullSession.capacity
      ? []
      : members
          .filter((member) => !bookings.some((booking) => booking.sessionId === fullSession.id && booking.memberId === member.id))
          .filter((member) => isEntitled(member, fullSession))
          .slice(0, WAITLIST_LENGTH)
          .map((member, position) => ({
            id: WaitlistEntryId.parse(newId()),
            sessionId: fullSession.id,
            memberId: member.id,
            status: "waiting",
            joinedAt: before(now, (WAITLIST_LENGTH - position) * HOUR_MS),
            leftAt: null,
          }));

  return {
    pastSessions,
    classPacks: packs.map(({ pack, creditsUsed }) => ({ ...pack, creditsUsed })),
    bookings,
    waitlist,
  };
}
