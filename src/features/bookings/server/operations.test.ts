import "server-only";
import { setUpTestDatabase } from "@/lib/server/test-database";
import { beforeEach, describe, expect, it } from "vitest";
import { addClassType } from "@/features/class-types";
import { getMember, type Member, type Membership, signUpMember, storeSeedMemberships } from "@/features/members";
import { insertTestMemberAccount } from "@/lib/server/test-accounts";
import { addSession, type Session } from "@/features/sessions";
import {
  bookMember,
  cancelBooking,
  cancelOwnBooking,
  changeMembershipLastDay,
  joinWaitlist,
  leaveOwnWaitlistEntry,
  membershipBookingDates,
  previewMembershipLastDay,
} from "./operations";
import { parseWallClock } from "@/lib/studio-time";
import { studioInTimeZone, setStudioTimeZone } from "@/lib/studio-time-zone-for-tests";
import { listBookings, listWaitlist } from "./repository";

setUpTestDatabase();
studioInTimeZone("UTC");

const NOW = new Date("2030-03-01T20:00:00.000Z");
const LAST_DAY = "2030-03-02";

function signUp(name: string) {
  const email = `${name.toLowerCase()}@example.com`;
  return signUpMember({ name, email }, insertTestMemberAccount(email));
}

async function memberWithMembership(name: string, membership: Omit<Membership, "lastDay">): Promise<Member> {
  const signedUp = await signUp(name);
  if (!signedUp.ok) throw new Error(`could not sign up ${name}`);
  const stored = (await storeSeedMemberships([{ memberId: signedUp.member.id, membership }])).find((candidate) => candidate.id === signedUp.member.id);
  if (stored === undefined) throw new Error(`could not start ${name}'s membership`);
  return stored;
}

function member(name: string): Promise<Member> {
  return memberWithMembership(name, { plan: "monthly", startsOn: "2030-01-01" });
}

async function session(startsAt: string, capacity = 5): Promise<Session> {
  const added = await addClassType({ name: "Spin", defaultDurationMinutes: 45, defaultCapacity: 20 });
  const classType = added.ok ? added.classType : added.existing;
  return addSession({ classTypeId: classType.id, startsAt: new Date(startsAt), coach: "Rae", capacity }, classType);
}

async function book(sessionId: Session["id"], who: Member) {
  const result = await bookMember(sessionId, who, NOW);
  if (!result.ok) throw new Error(`could not book ${who.name}: ${result.reason}`);
  return result.booking;
}

async function statusOf(bookingId: string) {
  return (await listBookings()).find((booking) => booking.id === bookingId)?.status;
}

describe("ending a membership", () => {
  it("cancels membership bookings after the last day, even inside the cutoff, and keeps the one on the last day", async () => {
    const mia = await member("Mia");
    const onLastDay = await session("2030-03-02T19:00:00.000Z");
    const insideCutoff = await session("2030-03-03T02:00:00.000Z");
    const later = await session("2030-03-10T18:00:00.000Z");
    const kept = await book(onLastDay.id, mia);
    const soon = await book(insideCutoff.id, mia);
    const far = await book(later.id, mia);

    const result = await changeMembershipLastDay(mia.id, LAST_DAY, NOW);

    expect(result.ok && result.cancelled.map((booking) => booking.id).sort()).toEqual([soon.id, far.id].sort());
    expect(await statusOf(kept.id)).toBe("booked");
    expect(await statusOf(soon.id)).toBe("cancelled");
    expect(await statusOf(far.id)).toBe("cancelled");
    expect((await getMember(mia.id))?.membership?.lastDay).toBe(LAST_DAY);
  });

  it("promotes the first member waiting for each freed spot", async () => {
    const mia = await member("Mia");
    const pam = await member("Pam");
    const full = await session("2030-03-10T18:00:00.000Z", 1);
    await book(full.id, mia);
    expect((await joinWaitlist(full.id, pam, NOW)).ok).toBe(true);

    const result = await changeMembershipLastDay(mia.id, LAST_DAY, NOW);

    expect(result.ok && result.promotedMemberIds).toEqual([pam.id]);
    const booked = (await listBookings()).filter((booking) => booking.sessionId === full.id && booking.status === "booked");
    expect(booked.map((booking) => booking.memberId)).toEqual([pam.id]);
    expect((await listWaitlist()).map((entry) => entry.status)).toEqual(["promoted"]);
  });

  it("cancels more when moved earlier, and restores nothing when moved later or removed", async () => {
    const mia = await member("Mia");
    const day3 = await book((await session("2030-03-03T18:00:00.000Z")).id, mia);
    const day5 = await book((await session("2030-03-05T18:00:00.000Z")).id, mia);
    const day8 = await book((await session("2030-03-08T18:00:00.000Z")).id, mia);

    await changeMembershipLastDay(mia.id, "2030-03-06", NOW);
    expect([await statusOf(day3.id), await statusOf(day5.id), await statusOf(day8.id)]).toEqual(["booked", "booked", "cancelled"]);
    await changeMembershipLastDay(mia.id, "2030-03-04", NOW);
    expect([await statusOf(day3.id), await statusOf(day5.id)]).toEqual(["booked", "cancelled"]);
    await changeMembershipLastDay(mia.id, "2030-03-02", NOW);
    expect(await statusOf(day3.id)).toBe("cancelled");

    const removed = await changeMembershipLastDay(mia.id, null, NOW);
    expect(removed.ok && removed.cancelled).toEqual([]);
    expect([await statusOf(day3.id), await statusOf(day5.id), await statusOf(day8.id)]).toEqual(["cancelled", "cancelled", "cancelled"]);
    expect((await getMember(mia.id))?.membership?.lastDay).toBeNull();
  });

  it("previews, without changing anything, exactly the bookings that ending then cancels", async () => {
    const mia = await member("Mia");
    const onLastDay = await session("2030-03-02T19:00:00.000Z");
    const later = await session("2030-03-10T18:00:00.000Z");
    const kept = await book(onLastDay.id, mia);
    const far = await book(later.id, mia);

    const preview = await previewMembershipLastDay(mia.id, LAST_DAY, NOW);

    expect(preview).toEqual({ ok: true, cancels: 1 });
    expect(await statusOf(far.id)).toBe("booked");
    expect((await getMember(mia.id))?.membership?.lastDay).toBeNull();
    const ended = await changeMembershipLastDay(mia.id, LAST_DAY, NOW);
    expect(ended.ok && ended.cancelled.map((booking) => booking.id)).toEqual([far.id]);
    expect(await statusOf(kept.id)).toBe("booked");
  });

  it("refuses in the preview what ending would refuse", async () => {
    const mia = await member("Mia");
    expect(await previewMembershipLastDay(mia.id, "2030-02-28", NOW)).toEqual({ ok: false, reason: "before-today" });
    expect(await previewMembershipLastDay(crypto.randomUUID(), LAST_DAY, NOW)).toEqual({ ok: false, reason: "missing-member" });
  });

  it("refuses a last day before today", async () => {
    const mia = await member("Mia");
    expect(await changeMembershipLastDay(mia.id, "2030-02-28", NOW)).toEqual({ ok: false, reason: "before-today" });
  });
});

function studioWallClock(month: number, day: number, hour: number, minute: number): Date {
  const twoDigits = (value: number) => String(value).padStart(2, "0");
  const at = parseWallClock(`2030-${twoDigits(month)}-${twoDigits(day)}T${twoDigits(hour)}:${twoDigits(minute)}`);
  if (at === undefined) throw new Error("not a wall-clock time in the studio");
  return at;
}

describe.each(["Australia/Melbourne", "America/Los_Angeles", "UTC"])("a membership in a studio in %s", (zone) => {
  beforeEach(() => {
    setStudioTimeZone(zone);
  });

  async function localSession(month: number, day: number, hour: number, minute: number): Promise<Session> {
    const added = await addClassType({ name: "Spin", defaultDurationMinutes: 45, defaultCapacity: 20 });
    const classType = added.ok ? added.classType : added.existing;
    return addSession({ classTypeId: classType.id, startsAt: studioWallClock(month, day, hour, minute), coach: "Rae", capacity: 5 }, classType);
  }

  it("pays only for sessions from the first minute of the start date in the studio", async () => {
    const sol = await memberWithMembership("Sol", { plan: "monthly", startsOn: "2030-03-03" });
    const dayBefore = await localSession(3, 2, 23, 30);
    const firstMinutes = await localSession(3, 3, 0, 30);

    expect(await bookMember(dayBefore.id, sol, NOW)).toEqual({ ok: false, reason: "no-entitlement" });
    const booked = await bookMember(firstMinutes.id, sol, NOW);
    expect(booked.ok && booked.booking.entitlement).toEqual({ kind: "membership" });
  });

  it("ending it keeps a session late on the last day in the studio and cancels one early the next day", async () => {
    const mia = await member("Mia");
    const lateOnLastDay = await book((await localSession(3, 2, 23, 30)).id, mia);
    const earlyNextDay = await book((await localSession(3, 3, 0, 30)).id, mia);

    expect(await previewMembershipLastDay(mia.id, LAST_DAY, NOW)).toEqual({ ok: true, cancels: 1 });
    const result = await changeMembershipLastDay(mia.id, LAST_DAY, NOW);

    expect(result.ok && result.cancelled.map((booking) => booking.id)).toEqual([earlyNextDay.id]);
    expect(await statusOf(lateOnLastDay.id)).toBe("booked");
    expect(await statusOf(earlyNextDay.id)).toBe("cancelled");
    expect(await membershipBookingDates(mia.id)).toEqual([LAST_DAY]);
  });
});

describe("a booking made at the same moment as the end", () => {
  it.each([
    ["the end first", true],
    ["the booking first", false],
  ])("never leaves a membership booking after the last day, with %s", async (_order, endFirst) => {
    const mia = await member("Mia");
    const later = await session("2030-03-10T18:00:00.000Z");
    const staleMia = mia;
    const end = () => changeMembershipLastDay(mia.id, LAST_DAY, NOW);
    const booking = () => bookMember(later.id, staleMia, NOW);

    const [first, second] = endFirst ? [end(), booking()] : [booking(), end()];
    await Promise.all([first, second]);

    const held = (await listBookings()).filter((candidate) => candidate.sessionId === later.id && candidate.status === "booked");
    expect(held).toEqual([]);
  });

  it("never leaves one when the booking starts at any point while the end is under way", async () => {
    const mia = await member("Mia");
    for (let ticks = 0; ticks < 40; ticks += 1) {
      const later = await session(`2030-03-${String(10 + (ticks % 15)).padStart(2, "0")}T18:00:00.000Z`);
      const ending = changeMembershipLastDay(mia.id, LAST_DAY, NOW);
      for (let tick = 0; tick < ticks; tick += 1) await new Promise((resolve) => setImmediate(resolve));
      await Promise.all([ending, bookMember(later.id, mia, NOW)]);
      const held = (await listBookings()).filter((candidate) => candidate.sessionId === later.id && candidate.status === "booked");
      expect(held, `booking started ${String(ticks)} ticks after the end`).toEqual([]);
      await changeMembershipLastDay(mia.id, null, NOW);
    }
  });

  it("finishes alongside member writes without deadlocking, in a state some order of them explains", async () => {
    const mia = await member("Mia");
    const later = await session("2030-03-10T18:00:00.000Z");
    const [ended, ben, booked, extended, cy] = await Promise.all([
      changeMembershipLastDay(mia.id, LAST_DAY, NOW),
      signUp("Ben"),
      bookMember(later.id, mia, NOW),
      changeMembershipLastDay(mia.id, "2030-03-20", NOW),
      signUp("Cy"),
    ]);

    expect([ended.ok, extended.ok]).toEqual([true, true]);
    expect(["booked", "no-entitlement"]).toContain(booked.ok ? "booked" : booked.reason);
    const signedUp = [ben, cy].flatMap((result) => (result.ok ? [result.member.id] : []));
    expect(await Promise.all(signedUp.map(async (id) => (await getMember(id))?.name))).toEqual(["Ben", "Cy"]);
    const lastDay = (await getMember(mia.id))?.membership?.lastDay ?? "";
    expect([LAST_DAY, "2030-03-20"]).toContain(lastDay);
    expect((await membershipBookingDates(mia.id)).filter((date) => date > lastDay)).toEqual([]);
  }, 5_000);
});

describe("a member acting on their own bookings", () => {
  it("cannot cancel another member's booking, even claiming it is late", async () => {
    const mia = await member("Mia");
    const pam = await member("Pam");
    const held = await book((await session("2030-03-10T18:00:00.000Z")).id, mia);

    expect(await cancelOwnBooking(held.id, pam.id, NOW, { lateConfirmed: true })).toEqual({ ok: false, reason: "not-yours" });
    expect(await statusOf(held.id)).toBe("booked");
  });

  it("cancels before the cutoff without confirming, and a confirmation sent early still counts as on time", async () => {
    const mia = await member("Mia");
    const first = await book((await session("2030-03-10T18:00:00.000Z")).id, mia);
    const second = await book((await session("2030-03-11T18:00:00.000Z")).id, mia);

    expect((await cancelOwnBooking(first.id, mia.id, NOW, { lateConfirmed: false })).ok).toBe(true);
    expect((await cancelOwnBooking(second.id, mia.id, NOW, { lateConfirmed: true })).ok).toBe(true);
    expect([await statusOf(first.id), await statusOf(second.id)]).toEqual(["cancelled", "cancelled"]);
  });

  it("changes nothing after the cutoff until the member confirms, then late-cancels and promotes the next member", async () => {
    const mia = await member("Mia");
    const pam = await member("Pam");
    const soon = await session("2030-03-02T02:00:00.000Z", 1);
    const held = await book(soon.id, mia);
    expect((await joinWaitlist(soon.id, pam, NOW)).ok).toBe(true);

    const unconfirmed = await cancelOwnBooking(held.id, mia.id, NOW, { lateConfirmed: false });
    expect(!unconfirmed.ok && unconfirmed.reason).toBe("needs-late-confirmation");
    expect(await statusOf(held.id)).toBe("booked");

    const confirmed = await cancelOwnBooking(held.id, mia.id, NOW, { lateConfirmed: true });
    expect(confirmed.ok && confirmed.promotedMemberIds).toEqual([pam.id]);
    expect(await statusOf(held.id)).toBe("late-cancelled");
  });

  it("cannot cancel a booking once its session has started, as staff cannot either", async () => {
    const mia = await member("Mia");
    const held = await book((await session("2030-03-02T02:00:00.000Z")).id, mia);

    const refused = await cancelOwnBooking(held.id, mia.id, new Date("2030-03-02T02:00:00.000Z"), { lateConfirmed: true });
    expect(!refused.ok && refused.reason).toBe("session-started");
    const staffRefused = await cancelBooking(held.id, new Date("2030-03-02T02:00:00.000Z"));
    expect(!staffRefused.ok && staffRefused.reason).toBe("session-started");
    expect(await statusOf(held.id)).toBe("booked");
  });

  it("cannot take another member off a waitlist, and leaves their own place", async () => {
    const mia = await member("Mia");
    const pam = await member("Pam");
    const full = await session("2030-03-10T18:00:00.000Z", 1);
    await book(full.id, mia);
    expect((await joinWaitlist(full.id, pam, NOW)).ok).toBe(true);
    const [place] = await listWaitlist();
    if (place === undefined) throw new Error("Pam is not on the waitlist");

    expect(await leaveOwnWaitlistEntry(place.id, mia.id, NOW)).toEqual({ ok: false, reason: "not-yours" });
    expect((await listWaitlist()).map((entry) => entry.status)).toEqual(["waiting"]);
    expect((await leaveOwnWaitlistEntry(place.id, pam.id, NOW)).ok).toBe(true);
    expect((await listWaitlist()).map((entry) => entry.status)).toEqual(["left"]);
  });
});
