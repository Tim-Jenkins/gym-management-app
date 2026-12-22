import "server-only";
import { collection, createStore, type Writer } from "@/lib/server/json-store";
import { Booking, WaitlistEntry } from "../model";

const BOOKINGS = collection("bookings", Booking);
const WAITLIST = collection("waitlist", WaitlistEntry);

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
