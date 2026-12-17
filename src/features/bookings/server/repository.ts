import "server-only";
import { readCollection, writeCollection } from "@/lib/server/json-store";
import { Booking, WaitlistEntry } from "../model";

const COLLECTION = "bookings";
const WAITLIST_COLLECTION = "waitlist";

let lastChange: Promise<unknown> = Promise.resolve();

export function oneChangeAtATime<T>(change: () => Promise<T>): Promise<T> {
  const result = lastChange.then(change);
  lastChange = result.catch(() => undefined);
  return result;
}

export async function readBookings(): Promise<Booking[]> {
  return readCollection(COLLECTION, Booking);
}

export async function writeBookings(bookings: readonly Booking[]): Promise<void> {
  await writeCollection(COLLECTION, bookings);
}

export function storeSeedBookings(seeds: { readonly bookings: readonly Booking[]; readonly waitlist: readonly WaitlistEntry[] }): Promise<void> {
  return oneChangeAtATime(async () => {
    const [bookings, waitlist] = await Promise.all([readBookings(), readWaitlist()]);
    await writeWaitlist([...waitlist, ...WaitlistEntry.array().parse(seeds.waitlist)]);
    await writeBookings([...bookings, ...Booking.array().parse(seeds.bookings)]);
  });
}

export async function listSessionBookings(sessionId: string): Promise<Booking[]> {
  return (await readBookings()).filter((booking) => booking.sessionId === sessionId);
}

export async function readWaitlist(): Promise<WaitlistEntry[]> {
  return readCollection(WAITLIST_COLLECTION, WaitlistEntry);
}

export async function writeWaitlist(waitlist: readonly WaitlistEntry[]): Promise<void> {
  await writeCollection(WAITLIST_COLLECTION, waitlist);
}

export async function listSessionWaitlist(sessionId: string): Promise<WaitlistEntry[]> {
  return (await readWaitlist()).filter((entry) => entry.sessionId === sessionId);
}
