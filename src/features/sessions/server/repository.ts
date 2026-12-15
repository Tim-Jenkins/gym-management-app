import "server-only";
import type { ClassType } from "@/features/class-types";
import { readCollection, writeCollection } from "@/lib/server/json-store";
import { type NewSession, Session, SessionId, sortByStart } from "../model";

const COLLECTION = "sessions";

export async function listSessions(): Promise<Session[]> {
  return sortByStart(await readCollection(COLLECTION, Session));
}

export async function findSession(id: SessionId): Promise<Session | undefined> {
  const sessions = await readCollection(COLLECTION, Session);
  return sessions.find((session) => session.id === id);
}

export async function addSession(input: NewSession, classType: ClassType): Promise<Session> {
  const sessions = await readCollection(COLLECTION, Session);
  const session = Session.parse({
    id: SessionId.parse(crypto.randomUUID()),
    classTypeId: classType.id,
    startsAt: input.startsAt.toISOString(),
    durationMinutes: classType.defaultDurationMinutes,
    coach: input.coach,
    capacity: input.capacity,
    createdAt: new Date().toISOString(),
  });
  await writeCollection(COLLECTION, [...sessions, session]);
  return session;
}

export async function saveSession(session: Session): Promise<void> {
  const sessions = await readCollection(COLLECTION, Session);
  await writeCollection(
    COLLECTION,
    sessions.map((existing) => (existing.id === session.id ? session : existing)),
  );
}
