import "server-only";
import { ClassPackId, refundCredit, spendCredit } from "@/features/class-packs";
import { changeLastDay, getMember, hasActiveMembership, type Member, type MembershipChangeRefusal, setLastDay, studioDate } from "@/features/members";
import {
  cancelSession,
  type EditSessionResult,
  findSession,
  isCancelled,
  type Session,
  type SessionChangesInput,
  SessionId,
  saveSessionChanges,
  sessionStartsAt,
} from "@/features/sessions";
import {
  Booking,
  BookingId,
  type BookingRefusal,
  bookedCount,
  type CancellationRefusal,
  cancellationRefusal,
  cancellationStatus,
  cancelledByLastDay,
  clearWaitlist,
  type Entitlement,
  hasAnyBooking,
  isBooked,
  type LeaveWaitlistRefusal,
  leaveWaitlist,
  memberCancellationRefusal,
  promoteFromWaitlist,
  spotRefusal,
  WaitlistEntry,
  WaitlistEntryId,
  type WaitlistRefusal,
  waitingFor,
  waitlistRefusal,
  withdraw,
} from "../model";
import type { Writer } from "@/lib/server/json-store";
import { changeBookings, listBookings, readBookings, readWaitlist, writeBookings, writeWaitlist } from "./repository";

function sessionFacts(session: Session) {
  return { id: session.id, startsAt: sessionStartsAt(session), capacity: session.capacity, cancelled: isCancelled(session) };
}

async function claimEntitlement(memberId: string, sessionStart: Date): Promise<Entitlement | undefined> {
  const member = await getMember(memberId);
  if (member === undefined) return undefined;
  if (hasActiveMembership(member, sessionStart)) return { kind: "membership" };
  const spent = await spendCredit(member.id);
  return spent.ok ? { kind: "credit", packId: spent.packId } : undefined;
}

async function returnCredit(packId: string): Promise<void> {
  const refunded = await refundCredit(ClassPackId.parse(packId));
  if (!refunded.ok) throw new Error(`Could not return a credit to class pack ${packId}: ${refunded.reason}`);
}

export function bookMember(
  sessionId: SessionId,
  member: Member,
  now: Date,
): Promise<{ readonly ok: true; readonly booking: Booking } | { readonly ok: false; readonly reason: BookingRefusal | "missing-session" }> {
  return changeBookings(async (writer) => {
    const session = await findSession(sessionId);
    if (session === undefined) return { ok: false, reason: "missing-session" };
    const bookings = await readBookings(writer);
    const refusal = spotRefusal(sessionFacts(session), member.id, bookings, now);
    if (refusal !== undefined) return { ok: false, reason: refusal };
    const entitlement = await claimEntitlement(member.id, sessionStartsAt(session));
    if (entitlement === undefined) return { ok: false, reason: "no-entitlement" };
    const booking = Booking.parse({
      id: newBookingId(),
      sessionId: session.id,
      memberId: member.id,
      entitlement,
      status: "booked",
      bookedAt: now.toISOString(),
      cancelledAt: null,
    });
    try {
      await writeBookings(writer, [...bookings, booking]);
    } catch (error) {
      if (entitlement.kind === "credit") await returnCredit(entitlement.packId);
      throw error;
    }
    return { ok: true, booking };
  });
}

function newBookingId(): BookingId {
  return BookingId.parse(crypto.randomUUID());
}

async function promoteWaiting(writer: Writer, session: Session, bookings: readonly Booking[], now: Date): Promise<readonly Booking[]> {
  const sessionStart = sessionStartsAt(session);
  const waitlist = await readWaitlist(writer);
  const result = await promoteFromWaitlist({
    session: sessionFacts(session),
    bookings,
    waitlist,
    now,
    newBookingId,
    claim: (memberId) => claimEntitlement(memberId, sessionStart),
  });
  if (result.left.length === 0) return [];
  try {
    await writeWaitlist(writer, result.waitlist);
    await writeBookings(writer, result.bookings);
  } catch (error) {
    for (const booking of result.promoted) if (booking.entitlement.kind === "credit") await returnCredit(booking.entitlement.packId);
    await writeWaitlist(writer, waitlist);
    throw error;
  }
  return result.promoted;
}

async function freeSpots(
  writer: Writer,
  session: Session,
  bookings: readonly Booking[],
  withdrawn: readonly Booking[],
  refunds: readonly string[],
  now: Date,
): Promise<readonly Booking[]> {
  const byId = new Map(withdrawn.map((booking) => [booking.id, booking]));
  const remaining = bookings.map((booking) => byId.get(booking.id) ?? booking);
  await writeBookings(writer, remaining);
  for (const packId of refunds) await returnCredit(packId);
  return promoteWaiting(writer, session, remaining, now);
}

export function cancelBooking(
  bookingId: BookingId,
  now: Date,
): Promise<
  | { readonly ok: true; readonly booking: Booking; readonly promotedMemberIds: readonly string[] }
  | { readonly ok: false; readonly reason: "missing" }
  | { readonly ok: false; readonly reason: CancellationRefusal; readonly booking: Booking }
> {
  return changeBookings(async (writer) => {
    const found = await findBookingAndSession(writer, bookingId);
    if (found === undefined) return { ok: false, reason: "missing" };
    return withdrawAndPromote(writer, found, now);
  });
}

type BookingAndSession = { readonly bookings: readonly Booking[]; readonly booking: Booking; readonly session: Session };

async function findBookingAndSession(writer: Writer, bookingId: BookingId): Promise<BookingAndSession | undefined> {
  const bookings = await readBookings(writer);
  const booking = bookings.find((candidate) => candidate.id === bookingId);
  const session = booking === undefined ? undefined : await findSession(SessionId.parse(booking.sessionId));
  return booking === undefined || session === undefined ? undefined : { bookings, booking, session };
}

async function withdrawAndPromote(
  writer: Writer,
  { bookings, booking, session }: BookingAndSession,
  now: Date,
): Promise<
  | { readonly ok: true; readonly booking: Booking; readonly promotedMemberIds: readonly string[] }
  | { readonly ok: false; readonly reason: CancellationRefusal; readonly booking: Booking }
> {
  const refusal = cancellationRefusal(booking, sessionStartsAt(session), now);
  if (refusal !== undefined) return { ok: false, reason: refusal, booking };
  const withdrawn = withdraw(booking, cancellationStatus(sessionStartsAt(session), now), now);
  if (!withdrawn.ok) return { ok: false, reason: withdrawn.reason, booking };
  const promoted = await freeSpots(writer, session, bookings, [withdrawn.booking], withdrawn.refundPackId === undefined ? [] : [withdrawn.refundPackId], now);
  return { ok: true, booking: withdrawn.booking, promotedMemberIds: promoted.map((promotion) => promotion.memberId) };
}

export function cancelOwnBooking(
  bookingId: BookingId,
  memberId: string,
  now: Date,
  { lateConfirmed }: { readonly lateConfirmed: boolean },
): Promise<
  | { readonly ok: true; readonly booking: Booking; readonly promotedMemberIds: readonly string[] }
  | { readonly ok: false; readonly reason: "missing" | "not-yours" }
  | { readonly ok: false; readonly reason: CancellationRefusal | "needs-late-confirmation"; readonly booking: Booking }
> {
  return changeBookings(async (writer) => {
    const found = await findBookingAndSession(writer, bookingId);
    if (found === undefined) return { ok: false, reason: "missing" };
    const refusal = memberCancellationRefusal(found.booking, memberId, sessionStartsAt(found.session), now, lateConfirmed);
    if (refusal === "not-yours") return { ok: false, reason: refusal };
    if (refusal !== undefined) return { ok: false, reason: refusal, booking: found.booking };
    return withdrawAndPromote(writer, found, now);
  });
}

export function cancelSessionAndBookings(
  sessionId: SessionId,
  now: Date,
): Promise<{ readonly ok: true; readonly bookingsCancelled: number; readonly memberIds: readonly string[] } | { readonly ok: false; readonly reason: "missing" | "already-cancelled" | "started" }> {
  return changeBookings(async (writer) => {
    const cancelled = await cancelSession(sessionId, now);
    if (!cancelled.ok) return cancelled;
    const bookings = await readBookings(writer);
    const withdrawn = bookings
      .filter((booking) => booking.sessionId === sessionId && isBooked(booking))
      .map((booking) => withdraw(booking, "cancelled", now))
      .flatMap((result) => (result.ok ? [result] : []));
    await freeSpots(
      writer,
      cancelled.session,
      bookings,
      withdrawn.map((result) => result.booking),
      withdrawn.flatMap((result) => (result.refundPackId === undefined ? [] : [result.refundPackId])),
      now,
    );
    const cleared = clearWaitlist(await readWaitlist(writer), sessionId, now);
    if (cleared.cleared > 0) await writeWaitlist(writer, cleared.waitlist);
    return { ok: true, bookingsCancelled: withdrawn.length, memberIds: withdrawn.map((result) => result.booking.memberId) };
  });
}

export function editSessionWithBookings(
  sessionId: SessionId,
  input: SessionChangesInput,
  now: Date,
): Promise<Exclude<EditSessionResult, { readonly status: "idle" }>> {
  return changeBookings(async (writer) => {
    const bookings = await readBookings(writer);
    const result = await saveSessionChanges(sessionId, input, {
      now,
      bookedCount: bookedCount(bookings, sessionId),
      hasAnyBooking: hasAnyBooking(bookings, sessionId),
    });
    const saved = result.status === "saved" ? await findSession(sessionId) : undefined;
    if (saved !== undefined) await promoteWaiting(writer, saved, bookings, now);
    return result;
  });
}

export function joinWaitlist(
  sessionId: SessionId,
  member: Member,
  now: Date,
): Promise<{ readonly ok: true; readonly position: number } | { readonly ok: false; readonly reason: WaitlistRefusal | "missing-session" }> {
  return changeBookings(async (writer) => {
    const session = await findSession(sessionId);
    if (session === undefined) return { ok: false, reason: "missing-session" };
    const [bookings, waitlist] = await Promise.all([readBookings(writer), readWaitlist(writer)]);
    const refusal = waitlistRefusal(sessionFacts(session), member.id, bookings, waitlist, now);
    if (refusal !== undefined) return { ok: false, reason: refusal };
    const entry = WaitlistEntry.parse({
      id: WaitlistEntryId.parse(crypto.randomUUID()),
      sessionId: session.id,
      memberId: member.id,
      status: "waiting",
      joinedAt: now.toISOString(),
      leftAt: null,
    });
    const updated = [...waitlist, entry];
    await writeWaitlist(writer, updated);
    return { ok: true, position: waitingFor(updated, session.id).length };
  });
}

export function leaveWaitlistEntry(
  entryId: WaitlistEntryId,
  now: Date,
): Promise<
  | { readonly ok: true; readonly entry: WaitlistEntry }
  | { readonly ok: false; readonly reason: LeaveWaitlistRefusal; readonly entry: WaitlistEntry }
  | { readonly ok: false; readonly reason: "missing" }
> {
  return changeBookings(async (writer) => {
    const waitlist = await readWaitlist(writer);
    const entry = waitlist.find((candidate) => candidate.id === entryId);
    if (entry === undefined) return { ok: false, reason: "missing" };
    return leaveEntry(writer, waitlist, entry, now);
  });
}

export function leaveOwnWaitlistEntry(
  entryId: WaitlistEntryId,
  memberId: string,
  now: Date,
): Promise<
  | { readonly ok: true; readonly entry: WaitlistEntry }
  | { readonly ok: false; readonly reason: LeaveWaitlistRefusal; readonly entry: WaitlistEntry }
  | { readonly ok: false; readonly reason: "missing" | "not-yours" }
> {
  return changeBookings(async (writer) => {
    const waitlist = await readWaitlist(writer);
    const entry = waitlist.find((candidate) => candidate.id === entryId);
    if (entry === undefined) return { ok: false, reason: "missing" };
    if (entry.memberId !== memberId) return { ok: false, reason: "not-yours" };
    return leaveEntry(writer, waitlist, entry, now);
  });
}

async function leaveEntry(
  writer: Writer,
  waitlist: readonly WaitlistEntry[],
  entry: WaitlistEntry,
  now: Date,
): Promise<{ readonly ok: true; readonly entry: WaitlistEntry } | { readonly ok: false; readonly reason: LeaveWaitlistRefusal; readonly entry: WaitlistEntry }> {
  const result = leaveWaitlist(entry, now);
  if (!result.ok) return { ok: false, reason: result.reason, entry };
  await writeWaitlist(writer, waitlist.map((candidate) => (candidate.id === entry.id ? result.entry : candidate)));
  return result;
}

export async function changeMembershipLastDay(
  memberId: string,
  lastDay: string | null,
  now: Date,
): Promise<
  | { readonly ok: true; readonly member: Member; readonly cancelled: readonly Booking[]; readonly promotedMemberIds: readonly string[] }
  | { readonly ok: false; readonly reason: MembershipChangeRefusal | "missing-member" }
> {
  const changed = await changeLastDay(memberId, lastDay, now, (member, saved) =>
    saved === null ? Promise.resolve({ cancelled: [], promotedMemberIds: [] }) : cancelBookingsAfterLastDay(member.id, saved, now),
  );
  if (!changed.ok) return changed;
  return { ok: true, member: changed.member, ...changed.cancelled };
}

function cancelBookingsAfterLastDay(
  memberId: string,
  lastDay: string,
  now: Date,
): Promise<{ readonly cancelled: readonly Booking[]; readonly promotedMemberIds: readonly string[] }> {
  return changeBookings(async (writer) => {
    const bookings = await readBookings(writer);
    const sessions = await memberSessions(bookings, memberId);
    const ended = endedByLastDay(bookings, sessions, memberId, lastDay)
      .map((booking) => withdraw(booking, "cancelled", now))
      .flatMap((result) => (result.ok ? [result.booking] : []));
    if (ended.length === 0) return { cancelled: [], promotedMemberIds: [] };
    const byId = new Map(ended.map((booking) => [booking.id, booking]));
    await writeBookings(writer, bookings.map((booking) => byId.get(booking.id) ?? booking));
    const promoted: Booking[] = [];
    for (const sessionId of new Set(ended.map((booking) => booking.sessionId))) {
      const session = sessions.get(sessionId);
      if (session !== undefined) promoted.push(...(await promoteWaiting(writer, session, await readBookings(writer), now)));
    }
    return { cancelled: ended, promotedMemberIds: promoted.map((booking) => booking.memberId) };
  });
}

function endedByLastDay(bookings: readonly Booking[], sessions: ReadonlyMap<string, Session>, memberId: string, lastDay: string): Booking[] {
  return cancelledByLastDay(bookings, memberId, lastDay, (sessionId) => {
    const session = sessions.get(sessionId);
    return session === undefined ? undefined : studioDate(sessionStartsAt(session));
  });
}

export async function previewMembershipLastDay(
  memberId: string,
  lastDay: string,
  now: Date,
): Promise<{ readonly ok: true; readonly cancels: number } | { readonly ok: false; readonly reason: MembershipChangeRefusal | "missing-member" }> {
  const member = await getMember(memberId);
  if (member === undefined) return { ok: false, reason: "missing-member" };
  const allowed = setLastDay(member, lastDay, studioDate(now));
  if (!allowed.ok) return allowed;
  const bookings = await listBookings();
  return { ok: true, cancels: endedByLastDay(bookings, await memberSessions(bookings, memberId), memberId, lastDay).length };
}

async function memberSessions(bookings: readonly Booking[], memberId: string): Promise<Map<string, Session>> {
  const ids = new Set(bookings.filter((booking) => booking.memberId === memberId && isBooked(booking)).map((booking) => booking.sessionId));
  const sessions = await Promise.all([...ids].map((id) => findSession(SessionId.parse(id))));
  return new Map(sessions.flatMap((session) => (session === undefined ? [] : [[session.id, session]])));
}

export async function membershipBookingDates(memberId: string): Promise<string[]> {
  const bookings = (await listBookings()).filter((booking) => booking.memberId === memberId && isBooked(booking) && booking.entitlement.kind === "membership");
  const sessions = await memberSessions(bookings, memberId);
  return bookings.flatMap((booking) => {
    const session = sessions.get(booking.sessionId);
    return session === undefined ? [] : [studioDate(sessionStartsAt(session))];
  });
}
