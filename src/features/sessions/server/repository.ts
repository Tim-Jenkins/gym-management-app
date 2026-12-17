import "server-only";
import type { ClassType } from "@/features/class-types";
import { readCollection, writeCollection } from "@/lib/server/json-store";
import { cancelSessionAt, type EditContext, type EditSessionResult, editSession, type NewSession, Session, type SessionChangesInput, SessionId, sortByStart } from "../model";

const COLLECTION = "sessions";

let lastChange: Promise<unknown> = Promise.resolve();

function oneChangeAtATime<T>(change: () => Promise<T>): Promise<T> {
  const result = lastChange.then(change);
  lastChange = result.catch(() => undefined);
  return result;
}

export async function listSessions(): Promise<Session[]> {
  return sortByStart(await readCollection(COLLECTION, Session));
}

export async function findSession(id: SessionId): Promise<Session | undefined> {
  const sessions = await readCollection(COLLECTION, Session);
  return sessions.find((session) => session.id === id);
}

export function addSession(input: NewSession, classType: ClassType): Promise<Session> {
  return oneChangeAtATime(async () => {
    const sessions = await readCollection(COLLECTION, Session);
    const session = Session.parse({
      id: SessionId.parse(crypto.randomUUID()),
      classTypeId: classType.id,
      startsAt: input.startsAt.toISOString(),
      durationMinutes: classType.defaultDurationMinutes,
      coach: input.coach,
      capacity: input.capacity,
      createdAt: new Date().toISOString(),
      cancelledAt: null,
    });
    await writeCollection(COLLECTION, [...sessions, session]);
    return session;
  });
}

export function storeSeedSessions(seeds: readonly Session[]): Promise<void> {
  return oneChangeAtATime(async () => {
    const sessions = await readCollection(COLLECTION, Session);
    await writeCollection(COLLECTION, [...sessions, ...Session.array().parse(seeds)]);
  });
}

export function saveSessionChanges(
  id: SessionId,
  input: SessionChangesInput,
  context: EditContext,
): Promise<Exclude<EditSessionResult, { readonly status: "idle" }>> {
  return oneChangeAtATime(async () => {
    const session = await findSession(id);
    if (session === undefined) return { status: "missing" };
    const edited = editSession(session, input, context);
    if (!edited.ok) return { status: "invalid", fieldErrors: edited.fieldErrors };
    await saveSession(edited.session);
    return { status: "saved" };
  });
}

export function cancelSession(
  id: SessionId,
  now: Date,
): Promise<{ readonly ok: true; readonly session: Session } | { readonly ok: false; readonly reason: "missing" | "already-cancelled" | "started" }> {
  return oneChangeAtATime(async () => {
    const session = await findSession(id);
    if (session === undefined) return { ok: false, reason: "missing" };
    const cancelled = cancelSessionAt(session, now);
    if (!cancelled.ok) return cancelled;
    await saveSession(cancelled.session);
    return cancelled;
  });
}

async function saveSession(session: Session): Promise<void> {
  const sessions = await readCollection(COLLECTION, Session);
  await writeCollection(
    COLLECTION,
    sessions.map((existing) => (existing.id === session.id ? session : existing)),
  );
}
