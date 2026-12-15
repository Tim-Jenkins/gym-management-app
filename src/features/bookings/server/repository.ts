import "server-only";
import { readCollection, writeCollection } from "@/lib/server/json-store";
import { Booking } from "../model";

const COLLECTION = "bookings";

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

export async function listSessionBookings(sessionId: string): Promise<Booking[]> {
  return (await readBookings()).filter((booking) => booking.sessionId === sessionId);
}
