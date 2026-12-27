import "server-only";
import { setUpTestDatabase } from "@/lib/server/test-database";
import { describe, expect, it } from "vitest";
import { addClassType, type ClassType } from "@/features/class-types";
import { addSession, cancelSession, listSessions, saveSessionChanges } from "./repository";

const NOW = new Date();
const NEXT_WEEK = new Date(NOW.getTime() + 7 * 86_400_000);
const NO_BOOKINGS = { now: NOW, bookedCount: 0, hasAnyBooking: false };

setUpTestDatabase();

async function spin(): Promise<ClassType> {
  const added = await addClassType({ name: "Spin", defaultDurationMinutes: 45, defaultCapacity: 20 });
  return added.ok ? added.classType : added.existing;
}

async function schedule(coach: string) {
  const classType = await spin();
  return addSession({ classTypeId: classType.id, startsAt: NEXT_WEEK, coach, capacity: 10 }, classType);
}

describe("sessions changed at the same moment", () => {
  it("keeps a cancellation made while another session is being scheduled", async () => {
    const first = await schedule("Ana");
    const [cancelled] = await Promise.all([cancelSession(first.id, NOW), schedule("Ben"), schedule("Cy")]);
    expect(cancelled.ok).toBe(true);
    const stored = await listSessions();
    expect(stored.map((session) => session.coach).sort()).toEqual(["Ana", "Ben", "Cy"]);
    expect(stored.find((session) => session.id === first.id)?.cancelledAt).toBe(NOW.toISOString());
  });

  it("keeps every session scheduled and every edit saved at once", async () => {
    const first = await schedule("Ana");
    await Promise.all([saveSessionChanges(first.id, { coach: "Dee", capacity: "12" }, NO_BOOKINGS), ...["Ben", "Cy", "Eve"].map(schedule)]);
    const stored = await listSessions();
    expect(stored.map((session) => session.coach).sort()).toEqual(["Ben", "Cy", "Dee", "Eve"]);
    expect(stored.find((session) => session.id === first.id)?.capacity).toBe(12);
  });

  it("keeps an edit to one field made while another edit to the same session is saved", async () => {
    const first = await schedule("Ana");
    await Promise.all([
      saveSessionChanges(first.id, { coach: "Dee" }, NO_BOOKINGS),
      saveSessionChanges(first.id, { coach: "Ana", capacity: "12" }, NO_BOOKINGS),
      saveSessionChanges(first.id, { coach: "Dee" }, NO_BOOKINGS),
    ]);
    expect((await listSessions()).find((session) => session.id === first.id)?.capacity).toBe(12);
  });
});
