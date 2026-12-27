import { describe, expect, it } from "vitest";
import { cancellationStatus } from "@/features/bookings";
import { type ClassType, ClassTypeId } from "@/features/class-types";
import { hasActiveMembership, type Member, MemberId, studioDate } from "@/features/members";
import { type DemoActivity, demoActivity, demoClassTypes, demoLastDays, demoMembers, demoSessionSoon, demoSessions, sessionRecord } from "./model";
import { studioInTimeZone } from "@/lib/studio-time-zone-for-tests";

studioInTimeZone("UTC");

const randomUUID = () => crypto.randomUUID();
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

type DemoGym = DemoActivity & { readonly now: Date; readonly members: readonly Member[]; readonly upcomingSessions: DemoActivity["pastSessions"] };

function loadAt(now: Date): DemoGym {
  const classTypes: ClassType[] = demoClassTypes.map((input) => ({ ...input, id: ClassTypeId.parse(randomUUID()), createdAt: now.toISOString() }));
  const lastDays = new Map(demoLastDays(now).map(({ email, lastDay }) => [email, lastDay]));
  const members: Member[] = demoMembers(now).map((input) => ({
    id: MemberId.parse(randomUUID()),
    name: input.name,
    email: input.email,
    accountId: null,
    joinedAt: now.toISOString(),
    membership: input.membership === null ? null : { ...input.membership, lastDay: lastDays.get(input.email) ?? null },
  }));
  const upcomingSessions = [demoSessionSoon(now), ...demoSessions(now)].flatMap((session) => {
    const classType = classTypes.find(({ name }) => name === session.classTypeName);
    return classType === undefined ? [] : [sessionRecord(session, classType, randomUUID(), now)];
  });
  return { now, members, upcomingSessions, ...demoActivity({ now, members, classTypes, upcomingSessions, newId: randomUUID }) };
}

const loadTimes = Array.from({ length: 7 }, (_, day) => [0, 6.5, 9.25, 13, 20, 23.9].map((hour) => new Date(Date.UTC(2026, 11, 14 + day, 0, hour * 60)))).flat();

describe.each(loadTimes.map((now) => ({ now, gym: loadAt(now) })))("demo activity loaded at $now", ({ now, gym }) => {
  const sessions = [...gym.pastSessions, ...gym.upcomingSessions];
  const sessionOf = (id: string) => {
    const session = sessions.find((candidate) => candidate.id === id);
    if (session === undefined) throw new Error(`booking for unknown session ${id}`);
    return session;
  };
  const startOf = (id: string) => new Date(sessionOf(id).startsAt);
  const memberOf = (id: string) => {
    const member = gym.members.find((candidate) => candidate.id === id);
    if (member === undefined) throw new Error(`booking for unknown member ${id}`);
    return member;
  };
  const booked = gym.bookings.filter((booking) => booking.status === "booked");
  const bookedInto = (sessionId: string) => booked.filter((booking) => booking.sessionId === sessionId);

  it("adds a week of past sessions, all started before the load", () => {
    expect(gym.pastSessions).toHaveLength(12);
    expect(gym.pastSessions.every((session) => new Date(session.startsAt) < now && new Date(session.startsAt).getTime() > now.getTime() - 8 * DAY_MS)).toBe(true);
  });

  it("never books a session over its capacity, or a member into one session twice", () => {
    for (const session of sessions) expect(bookedInto(session.id).length).toBeLessThanOrEqual(session.capacity);
    const pairs = gym.bookings.map((booking) => `${booking.sessionId}/${booking.memberId}`);
    expect(new Set(pairs).size).toBe(pairs.length);
  });

  it("pays with a membership only on dates the membership covers, last day included", () => {
    for (const booking of gym.bookings.filter(({ entitlement }) => entitlement.kind === "membership")) {
      expect(hasActiveMembership(memberOf(booking.memberId), startOf(booking.sessionId))).toBe(true);
    }
  });

  it("pays with credits only from the member's own pack, and only when no membership covers the session", () => {
    for (const booking of gym.bookings) {
      if (booking.entitlement.kind !== "credit") continue;
      const { packId } = booking.entitlement;
      expect(gym.classPacks.find((pack) => pack.id === packId)?.memberId).toBe(booking.memberId);
      expect(hasActiveMembership(memberOf(booking.memberId), startOf(booking.sessionId))).toBe(false);
    }
  });

  it("counts every booked and late-cancelled credit booking as used, and no more than the pack holds", () => {
    for (const pack of gym.classPacks) {
      const spent = gym.bookings.filter(
        (booking) => booking.entitlement.kind === "credit" && booking.entitlement.packId === pack.id && booking.status !== "cancelled",
      ).length;
      expect(pack.creditsUsed).toBe(spent);
      expect(pack.creditsUsed).toBeLessThanOrEqual(pack.credits);
    }
  });

  it("books before the session starts and before the load, and cancels on the right side of the cutoff", () => {
    for (const booking of gym.bookings) {
      const start = startOf(booking.sessionId);
      expect(new Date(booking.bookedAt) < start && new Date(booking.bookedAt) <= now).toBe(true);
      if (booking.status === "booked") {
        expect(booking.cancelledAt).toBeNull();
        continue;
      }
      expect(start < now).toBe(true);
      const cancelledAt = new Date(booking.cancelledAt ?? "");
      expect(cancelledAt > new Date(booking.bookedAt) && cancelledAt < start).toBe(true);
      expect(cancellationStatus(start, cancelledAt)).toBe(booking.status);
    }
  });

  it("has a session two or more days ahead that is full, with members waiting who could take a freed spot", () => {
    const waiting = gym.waitlist.filter((entry) => entry.status === "waiting");
    expect(waiting).toHaveLength(2);
    for (const entry of waiting) {
      const session = sessionOf(entry.sessionId);
      expect(new Date(session.startsAt).getTime()).toBeGreaterThanOrEqual(now.getTime() + 2 * DAY_MS);
      expect(bookedInto(session.id)).toHaveLength(session.capacity);
      expect(bookedInto(session.id).some((booking) => booking.memberId === entry.memberId)).toBe(false);
      const member = memberOf(entry.memberId);
      const credits = gym.classPacks.filter((pack) => pack.memberId === member.id).reduce((total, pack) => total + pack.credits - pack.creditsUsed, 0);
      expect(hasActiveMembership(member, new Date(session.startsAt)) || credits > 0).toBe(true);
      expect(new Date(entry.joinedAt) <= now).toBe(true);
    }
  });

  it("books a session that starts within 12 hours of the load, so cancelling it is late", () => {
    const soon = gym.upcomingSessions.filter((session) => {
      const start = new Date(session.startsAt);
      return start > now && cancellationStatus(start, now) === "late-cancelled";
    });
    expect(soon.some((session) => bookedInto(session.id).length > 0)).toBe(true);
  });

  it("gives most members a few upcoming bookings, and some past ones, including cancellations", () => {
    const upcomingFor = (member: Member) => booked.filter((booking) => booking.memberId === member.id && startOf(booking.sessionId) > now).length;
    expect(gym.members.filter((member) => upcomingFor(member) >= 2).length).toBeGreaterThanOrEqual(8);
    const withPast = gym.members.filter((member) => gym.bookings.some((booking) => booking.memberId === member.id && startOf(booking.sessionId) < now));
    expect(withPast.length).toBeGreaterThanOrEqual(6);
    expect(gym.bookings.some((booking) => booking.status === "cancelled")).toBe(true);
    expect(gym.bookings.some((booking) => booking.status === "late-cancelled")).toBe(true);
  });

  it("sells a class pack to every member without a membership, and one pack has a single credit left", () => {
    for (const member of gym.members.filter(({ membership }) => membership === null)) {
      expect(gym.classPacks.some((pack) => pack.memberId === member.id)).toBe(true);
    }
    expect(gym.classPacks.some((pack) => pack.credits - pack.creditsUsed === 1)).toBe(true);
  });

  it("ends one membership with a last day within the next week, after which it pays for nothing", () => {
    const ending = gym.members.filter(({ membership }) => membership?.lastDay !== null && membership?.lastDay !== undefined);
    expect(ending).toHaveLength(1);
    const lastDay = ending[0]?.membership?.lastDay ?? "";
    expect(lastDay > studioDate(now)).toBe(true);
    expect(lastDay <= studioDate(new Date(now.getTime() + 7 * DAY_MS))).toBe(true);
  });
});
