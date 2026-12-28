import { z } from "zod";

export const BookingId = z.uuid().brand<"BookingId">();
export type BookingId = z.infer<typeof BookingId>;

const HOUR_MS = 3_600_000;
const CUTOFF_HOURS = 12;

export const Entitlement = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("membership") }),
  z.object({ kind: z.literal("credit"), packId: z.uuid() }),
]);
export type Entitlement = z.infer<typeof Entitlement>;

export const BookingStatus = z.enum(["booked", "cancelled", "late-cancelled"]);
export type BookingStatus = z.infer<typeof BookingStatus>;

export const Booking = z.object({
  id: BookingId,
  sessionId: z.uuid(),
  memberId: z.uuid(),
  entitlement: Entitlement,
  status: BookingStatus,
  bookedAt: z.iso.datetime(),
  cancelledAt: z.iso.datetime().nullable(),
});
export type Booking = z.infer<typeof Booking>;

export type SessionFacts = {
  readonly startsAt: Date;
  readonly capacity: number;
  readonly cancelled: boolean;
};

export type BookingRefusal = "session-cancelled" | "session-started" | "already-booked" | "session-full" | "no-entitlement";

export function isBooked(booking: Booking): boolean {
  return booking.status === "booked";
}

export function bookedCount(bookings: readonly Booking[], sessionId: string): number {
  return bookings.filter((booking) => booking.sessionId === sessionId && isBooked(booking)).length;
}

export function hasAnyBooking(bookings: readonly Booking[], sessionId: string): boolean {
  return bookings.some((booking) => booking.sessionId === sessionId);
}

export function spotRefusal(
  session: SessionFacts & { readonly id: string },
  memberId: string,
  bookings: readonly Booking[],
  now: Date,
): Exclude<BookingRefusal, "no-entitlement"> | undefined {
  if (session.cancelled) return "session-cancelled";
  if (now >= session.startsAt) return "session-started";
  if (bookings.some((booking) => booking.sessionId === session.id && booking.memberId === memberId && isBooked(booking))) return "already-booked";
  if (bookedCount(bookings, session.id) >= session.capacity) return "session-full";
  return undefined;
}

export function cutoffFor(startsAt: Date): Date {
  return new Date(startsAt.getTime() - CUTOFF_HOURS * HOUR_MS);
}

export function cancellationStatus(startsAt: Date, now: Date): "cancelled" | "late-cancelled" {
  return now < cutoffFor(startsAt) ? "cancelled" : "late-cancelled";
}

function creditToRefund(booking: Booking, status: Exclude<BookingStatus, "booked">): string | undefined {
  return status === "cancelled" && booking.entitlement.kind === "credit" ? booking.entitlement.packId : undefined;
}

export function withdraw(
  booking: Booking,
  status: Exclude<BookingStatus, "booked">,
  now: Date,
): { readonly ok: true; readonly booking: Booking; readonly refundPackId: string | undefined } | { readonly ok: false; readonly reason: "not-booked" } {
  if (!isBooked(booking)) return { ok: false, reason: "not-booked" };
  return { ok: true, booking: { ...booking, status, cancelledAt: now.toISOString() }, refundPackId: creditToRefund(booking, status) };
}

export function isAfterLastDay(sessionDate: string, lastDay: string): boolean {
  return sessionDate > lastDay;
}

export function cancelledByLastDay(
  bookings: readonly Booking[],
  memberId: string,
  lastDay: string,
  sessionDate: (sessionId: string) => string | undefined,
): Booking[] {
  return bookings.filter((booking) => {
    const date = sessionDate(booking.sessionId);
    return booking.memberId === memberId && isBooked(booking) && booking.entitlement.kind === "membership" && date !== undefined && isAfterLastDay(date, lastDay);
  });
}

export function bookingsCountLabel(count: number): string {
  return count === 1 ? "1 booking" : `${String(count)} bookings`;
}

export const WaitlistEntryId = z.uuid().brand<"WaitlistEntryId">();
export type WaitlistEntryId = z.infer<typeof WaitlistEntryId>;

export const WaitlistStatus = z.enum(["waiting", "promoted", "removed-no-entitlement", "cleared", "left"]);
export type WaitlistStatus = z.infer<typeof WaitlistStatus>;

export const WaitlistEntry = z.object({
  id: WaitlistEntryId,
  sessionId: z.uuid(),
  memberId: z.uuid(),
  status: WaitlistStatus,
  joinedAt: z.iso.datetime(),
  leftAt: z.iso.datetime().nullable(),
});
export type WaitlistEntry = z.infer<typeof WaitlistEntry>;

export type WaitlistRefusal = "session-cancelled" | "session-started" | "already-booked" | "already-waitlisted" | "session-not-full";

export function waitingFor(waitlist: readonly WaitlistEntry[], sessionId: string): WaitlistEntry[] {
  return waitlist.filter((entry) => entry.sessionId === sessionId && entry.status === "waiting");
}

export function waitlistRefusal(
  session: SessionFacts & { readonly id: string },
  memberId: string,
  bookings: readonly Booking[],
  waitlist: readonly WaitlistEntry[],
  now: Date,
): WaitlistRefusal | undefined {
  const spot = spotRefusal(session, memberId, bookings, now);
  if (spot === undefined) return "session-not-full";
  if (spot !== "session-full") return spot;
  if (waitingFor(waitlist, session.id).some((entry) => entry.memberId === memberId)) return "already-waitlisted";
  return undefined;
}

function leave(entry: WaitlistEntry, status: Exclude<WaitlistStatus, "waiting">, now: Date): WaitlistEntry {
  return { ...entry, status, leftAt: now.toISOString() };
}

function replaceEntries(waitlist: readonly WaitlistEntry[], changed: readonly WaitlistEntry[]): WaitlistEntry[] {
  const byId = new Map(changed.map((entry) => [entry.id, entry]));
  return waitlist.map((entry) => byId.get(entry.id) ?? entry);
}

export type MemberPlace = {
  readonly spotsLeft: number;
  readonly waiting: number;
  readonly yours: { readonly kind: "booked" } | { readonly kind: "waiting"; readonly position: number } | { readonly kind: "none" };
  readonly offer: "book" | "waitlist" | "none";
};

export function memberPlace(
  session: SessionFacts & { readonly id: string },
  memberId: string,
  bookings: readonly Booking[],
  waitlist: readonly WaitlistEntry[],
  now: Date,
): MemberPlace {
  const waiting = waitingFor(waitlist, session.id);
  const position = waiting.findIndex((entry) => entry.memberId === memberId) + 1;
  const booked = bookings.some((booking) => booking.sessionId === session.id && booking.memberId === memberId && isBooked(booking));
  return {
    spotsLeft: Math.max(0, session.capacity - bookedCount(bookings, session.id)),
    waiting: waiting.length,
    yours: booked ? { kind: "booked" } : position > 0 ? { kind: "waiting", position } : { kind: "none" },
    offer:
      spotRefusal(session, memberId, bookings, now) === undefined
        ? "book"
        : waitlistRefusal(session, memberId, bookings, waitlist, now) === undefined
          ? "waitlist"
          : "none",
  };
}

export type MemberBookings<S extends SessionFacts & { readonly id: string }> = {
  readonly upcoming: readonly { readonly booking: Booking; readonly session: S }[];
  readonly waiting: readonly { readonly entry: WaitlistEntry; readonly session: S; readonly position: number }[];
  readonly past: readonly { readonly booking: Booking; readonly session: S }[];
};

function isOpen(session: SessionFacts, now: Date): boolean {
  return !session.cancelled && now < session.startsAt;
}

function byStart<T extends { readonly session: SessionFacts }>(a: T, b: T): number {
  return a.session.startsAt.getTime() - b.session.startsAt.getTime();
}

export function memberBookings<S extends SessionFacts & { readonly id: string }>(
  memberId: string,
  sessions: readonly S[],
  bookings: readonly Booking[],
  waitlist: readonly WaitlistEntry[],
  now: Date,
): MemberBookings<S> {
  const sessionsById = new Map(sessions.map((session) => [session.id, session]));
  const withSession = (booking: Booking) => {
    const session = sessionsById.get(booking.sessionId);
    return session === undefined ? [] : [{ booking, session }];
  };
  const own = bookings.filter((booking) => booking.memberId === memberId).flatMap(withSession);
  const upcoming = own.filter(({ booking, session }) => isBooked(booking) && isOpen(session, now));
  const waiting = waitlist.flatMap((entry) => {
    const session = sessionsById.get(entry.sessionId);
    if (entry.memberId !== memberId || entry.status !== "waiting" || session === undefined || !isOpen(session, now)) return [];
    return [{ entry, session, position: waitingFor(waitlist, session.id).findIndex((candidate) => candidate.id === entry.id) + 1 }];
  });
  return {
    upcoming: upcoming.sort(byStart),
    waiting: waiting.sort(byStart),
    past: own.filter((held) => !upcoming.includes(held)).sort((a, b) => byStart(b, a)),
  };
}

export type CancellationRefusal = "not-booked" | "session-started";

export function cancellationRefusal(booking: Booking, sessionStart: Date, now: Date): CancellationRefusal | undefined {
  if (!isBooked(booking)) return "not-booked";
  if (now >= sessionStart) return "session-started";
  return undefined;
}

export function cancellationRefusalMessage(refusal: CancellationRefusal, memberName: string): string {
  switch (refusal) {
    case "not-booked":
      return "This booking is already cancelled.";
    case "session-started":
      return `${memberName}'s session has already started, so the booking can't be cancelled.`;
  }
}

export type MemberCancellationRefusal = "not-yours" | CancellationRefusal | "needs-late-confirmation";

export function memberCancellationRefusal(
  booking: Booking,
  memberId: string,
  sessionStart: Date,
  now: Date,
  lateConfirmed: boolean,
): MemberCancellationRefusal | undefined {
  if (booking.memberId !== memberId) return "not-yours";
  const refusal = cancellationRefusal(booking, sessionStart, now);
  if (refusal !== undefined) return refusal;
  if (cancellationStatus(sessionStart, now) === "late-cancelled" && !lateConfirmed) return "needs-late-confirmation";
  return undefined;
}

export function clearWaitlist(waitlist: readonly WaitlistEntry[], sessionId: string, now: Date): { readonly waitlist: WaitlistEntry[]; readonly cleared: number } {
  const cleared = waitingFor(waitlist, sessionId).map((entry) => leave(entry, "cleared", now));
  return { waitlist: replaceEntries(waitlist, cleared), cleared: cleared.length };
}

export type LeaveWaitlistRefusal = Exclude<WaitlistStatus, "waiting">;

export function leaveWaitlist(
  entry: WaitlistEntry,
  now: Date,
): { readonly ok: true; readonly entry: WaitlistEntry } | { readonly ok: false; readonly reason: LeaveWaitlistRefusal } {
  if (entry.status !== "waiting") return { ok: false, reason: entry.status };
  return { ok: true, entry: leave(entry, "left", now) };
}

export function leaveWaitlistRefusalMessage(refusal: LeaveWaitlistRefusal, memberName: string): string {
  switch (refusal) {
    case "promoted":
      return `${memberName} has already been promoted from the waitlist, so they can't be removed.`;
    case "removed-no-entitlement":
      return `${memberName} was already removed from the waitlist: ${waitlistRemovalReason}.`;
    case "cleared":
      return `${memberName} is no longer waiting: the session was cancelled and its waitlist cleared.`;
    case "left":
      return `${memberName} has already left the waitlist.`;
  }
}

export type Promotion = {
  readonly bookings: Booking[];
  readonly waitlist: WaitlistEntry[];
  readonly promoted: Booking[];
  readonly removed: WaitlistEntry[];
  readonly left: WaitlistEntry[];
};

export async function promoteFromWaitlist({
  session,
  bookings,
  waitlist,
  now,
  claim,
  newBookingId,
}: {
  readonly session: SessionFacts & { readonly id: string };
  readonly bookings: readonly Booking[];
  readonly waitlist: readonly WaitlistEntry[];
  readonly now: Date;
  readonly claim: (memberId: string) => Promise<Entitlement | undefined>;
  readonly newBookingId: () => BookingId;
}): Promise<Promotion> {
  const promoted: Booking[] = [];
  const left: WaitlistEntry[] = [];
  const removed: WaitlistEntry[] = [];
  const open = !session.cancelled && now < session.startsAt;
  for (const entry of open ? waitingFor(waitlist, session.id) : []) {
    if (bookings.some((held) => held.sessionId === session.id && held.memberId === entry.memberId && isBooked(held))) {
      left.push(leave(entry, "promoted", now));
      continue;
    }
    if (bookedCount([...bookings, ...promoted], session.id) >= session.capacity) break;
    const entitlement = await claim(entry.memberId);
    if (entitlement === undefined) {
      const gone = leave(entry, "removed-no-entitlement", now);
      left.push(gone);
      removed.push(gone);
      continue;
    }
    left.push(leave(entry, "promoted", now));
    promoted.push(
      Booking.parse({
        id: newBookingId(),
        sessionId: session.id,
        memberId: entry.memberId,
        entitlement,
        status: "booked",
        bookedAt: now.toISOString(),
        cancelledAt: null,
      }),
    );
  }
  return { bookings: [...bookings, ...promoted], waitlist: replaceEntries(waitlist, left), promoted, removed, left };
}

export function waitlistRefusalMessage(refusal: WaitlistRefusal, memberName: string): string {
  switch (refusal) {
    case "session-cancelled":
    case "session-started":
    case "already-booked":
      return refusalMessage(refusal, memberName);
    case "already-waitlisted":
      return `${memberName} is already on the waitlist.`;
    case "session-not-full":
      return `This session has a free spot, so book ${memberName} instead.`;
  }
}

export const waitlistRemovalReason = "no active membership or credits when a spot opened";

export const statusLabel: Record<BookingStatus, string> = {
  booked: "Booked",
  cancelled: "Cancelled",
  "late-cancelled": "Late-cancelled",
};

export function entitlementLabel(booking: Booking): string {
  if (booking.entitlement.kind === "membership") return "Membership";
  if (booking.status === "booked") return "1 credit used";
  return booking.status === "cancelled" ? "Credit returned" : "Credit forfeited";
}

export function refusalMessage(refusal: BookingRefusal, memberName: string): string {
  switch (refusal) {
    case "session-cancelled":
      return "This session is cancelled, so no one can be booked into it.";
    case "session-started":
      return "This session has started, so no one can be booked into it.";
    case "already-booked":
      return `${memberName} is already booked into this session.`;
    case "session-full":
      return "This session is full.";
    case "no-entitlement":
      return `${memberName} has no active membership and no credits left, so they can't be booked.`;
  }
}

export type BookResult =
  | { readonly status: "idle" }
  | { readonly status: "booked"; readonly memberName: string; readonly usedCredit: boolean }
  | { readonly status: "refused"; readonly message: string }
  | { readonly status: "invalid"; readonly message: string };

export type CancelBookingResult =
  | { readonly status: "idle" }
  | { readonly status: "done" }
  | { readonly status: "refused"; readonly message: string };

export type JoinWaitlistResult =
  | { readonly status: "idle" }
  | { readonly status: "joined"; readonly memberName: string; readonly position: number }
  | { readonly status: "refused"; readonly message: string }
  | { readonly status: "invalid"; readonly message: string };

export type LeaveWaitlistResult =
  | { readonly status: "idle" }
  | { readonly status: "left" }
  | { readonly status: "refused"; readonly message: string };

export type MembershipLastDayResult =
  | { readonly status: "idle" }
  | { readonly status: "done"; readonly lastDay: string | null; readonly message: string }
  | { readonly status: "refused"; readonly message: string; readonly entered: LastDayEntered };

export type LastDayEntered = { readonly lastDay: string; readonly savedLastDay: string };

export type CancelSessionResult =
  | { readonly status: "idle" }
  | { readonly status: "cancelled"; readonly bookingsCancelled: number }
  | { readonly status: "refused"; readonly message: string };
