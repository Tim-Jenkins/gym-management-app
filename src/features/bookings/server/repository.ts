import "server-only";
import { collection, createStore, type Reader, type Writer } from "@/lib/server/json-store";
import { Booking, WaitlistEntry } from "../model";

const BOOKINGS = collection("bookings", Booking);
const WAITLIST = collection("waitlist", WaitlistEntry);

const store = createStore([BOOKINGS, WAITLIST]);

export function changeBookings<R>(apply: (writer: Writer) => Promise<R>): Promise<R> {
  return store.change(apply);
}

export async function readBookings(from: Reader = store): Promise<Booking[]> {
  return from.read(BOOKINGS);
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
  return (await readBookings()).filter((booking) => booking.sessionId === sessionId);
}

export async function readWaitlist(from: Reader = store): Promise<WaitlistEntry[]> {
  return from.read(WAITLIST);
}

export async function writeWaitlist(writer: Writer, waitlist: readonly WaitlistEntry[]): Promise<void> {
  await writer.write(WAITLIST, waitlist);
}

export async function listSessionWaitlist(sessionId: string): Promise<WaitlistEntry[]> {
  return (await readWaitlist()).filter((entry) => entry.sessionId === sessionId);
}
