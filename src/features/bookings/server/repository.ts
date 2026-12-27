import "server-only";
import { bookings, waitlist } from "@/lib/server/schema";
import { collection, createStore, type Writer } from "@/lib/server/store";
import { Booking, WaitlistEntry } from "../model";

const BOOKINGS = collection(bookings, Booking, {
  toRow: ({ entitlement, ...booking }: Booking) => ({
    ...booking,
    entitlement: entitlement.kind,
    classPackId: entitlement.kind === "credit" ? entitlement.packId : null,
    bookedAt: new Date(booking.bookedAt),
    cancelledAt: booking.cancelledAt === null ? null : new Date(booking.cancelledAt),
  }),
  fromRow: ({ classPackId, ...row }) => ({
    ...row,
    entitlement: classPackId === null ? { kind: row.entitlement } : { kind: row.entitlement, packId: classPackId },
    bookedAt: row.bookedAt.toISOString(),
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
  }),
});

const WAITLIST = collection(waitlist, WaitlistEntry, {
  toRow: (entry: WaitlistEntry) => ({
    ...entry,
    joinedAt: new Date(entry.joinedAt),
    leftAt: entry.leftAt === null ? null : new Date(entry.leftAt),
  }),
  fromRow: (row) => ({ ...row, joinedAt: row.joinedAt.toISOString(), leftAt: row.leftAt?.toISOString() ?? null }),
});

const store = createStore([BOOKINGS, WAITLIST]);

export function changeBookings<R>(apply: (writer: Writer) => Promise<R>): Promise<R> {
  return store.change(apply);
}

export function readBookings(writer: Writer): Promise<Booking[]> {
  return writer.read(BOOKINGS);
}

export function listBookings(): Promise<Booking[]> {
  return store.read(BOOKINGS);
}

export async function writeBookings(writer: Writer, bookings: readonly Booking[]): Promise<void> {
  await writer.write(BOOKINGS, bookings);
}

export function storeSeedBookings(seeds: { readonly bookings: readonly Booking[]; readonly waitlist: readonly WaitlistEntry[] }): Promise<void> {
  return changeBookings(async (writer) => {
    const [bookings, waitlist] = await Promise.all([readBookings(writer), readWaitlist(writer)]);
    await writeWaitlist(writer, [...waitlist, ...WaitlistEntry.array().parse(seeds.waitlist)]);
    await writeBookings(writer, [...bookings, ...Booking.array().parse(seeds.bookings)]);
  });
}

export async function listSessionBookings(sessionId: string): Promise<Booking[]> {
  return (await listBookings()).filter((booking) => booking.sessionId === sessionId);
}

export function readWaitlist(writer: Writer): Promise<WaitlistEntry[]> {
  return writer.read(WAITLIST);
}

export function listWaitlist(): Promise<WaitlistEntry[]> {
  return store.read(WAITLIST);
}

export async function writeWaitlist(writer: Writer, waitlist: readonly WaitlistEntry[]): Promise<void> {
  await writer.write(WAITLIST, waitlist);
}

export async function listSessionWaitlist(sessionId: string): Promise<WaitlistEntry[]> {
  return (await listWaitlist()).filter((entry) => entry.sessionId === sessionId);
}
