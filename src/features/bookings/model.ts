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

export type CancelSessionResult =
  | { readonly status: "idle" }
  | { readonly status: "cancelled"; readonly bookingsCancelled: number }
  | { readonly status: "refused"; readonly message: string };
