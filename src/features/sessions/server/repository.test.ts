import "server-only";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type ClassType, ClassTypeId } from "@/features/class-types";
import { addSession, cancelSession, listSessions, saveSessionChanges } from "./repository";

const spin: ClassType = {
  id: ClassTypeId.parse("6f1c1f2e-8a5b-4c1d-9e2f-0a1b2c3d4e5f"),
  name: "Spin",
  defaultDurationMinutes: 45,
  defaultCapacity: 20,
  createdAt: "2026-12-01T00:00:00.000Z",
};
const NOW = new Date();
const NEXT_WEEK = new Date(NOW.getTime() + 7 * 86_400_000);
const NO_BOOKINGS = { now: NOW, bookedCount: 0, hasAnyBooking: false };

let dataDir = "";
const previousDataDir = process.env["DATA_DIR"];

beforeEach(async () => {
  dataDir = await mkdtemp(path.join(tmpdir(), "sessions-repository-"));
  process.env["DATA_DIR"] = dataDir;
});

afterEach(async () => {
  if (previousDataDir === undefined) delete process.env["DATA_DIR"];
  else process.env["DATA_DIR"] = previousDataDir;
  await rm(dataDir, { recursive: true, force: true });
});

function schedule(coach: string) {
  return addSession({ classTypeId: spin.id, startsAt: NEXT_WEEK, coach, capacity: 10 }, spin);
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
});
