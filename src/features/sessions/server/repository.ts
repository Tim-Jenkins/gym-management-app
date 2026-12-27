import "server-only";
import type { ClassType } from "@/features/class-types";
import { sessions } from "@/lib/server/schema";
import { collection, createStore, type Writer } from "@/lib/server/store";
import { cancelSessionAt, type EditContext, type EditSessionResult, editSession, type NewSession, Session, type SessionChangesInput, SessionId, sortByStart } from "../model";

const SESSIONS = collection(sessions, Session, {
  toRow: (session: Session) => ({
    ...session,
    startsAt: new Date(session.startsAt),
    createdAt: new Date(session.createdAt),
    cancelledAt: session.cancelledAt === null ? null : new Date(session.cancelledAt),
  }),
  fromRow: (row) => ({
    ...row,
    startsAt: row.startsAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
  }),
});

const store = createStore([SESSIONS]);

export async function listSessions(): Promise<Session[]> {
  return sortByStart(await store.read(SESSIONS));
}

export async function findSession(id: SessionId): Promise<Session | undefined> {
  return (await store.read(SESSIONS)).find((session) => session.id === id);
}

async function readSession(writer: Writer, id: SessionId): Promise<Session | undefined> {
  return (await writer.read(SESSIONS)).find((session) => session.id === id);
}

export function addSession(input: NewSession, classType: ClassType): Promise<Session> {
  return store.change(async (writer) => {
    const sessions = await writer.read(SESSIONS);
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
    await writer.write(SESSIONS, [...sessions, session]);
    return session;
  });
}

export function storeSeedSessions(seeds: readonly Session[]): Promise<void> {
  return store.change(async (writer) => {
    const sessions = await writer.read(SESSIONS);
    await writer.write(SESSIONS, [...sessions, ...Session.array().parse(seeds)]);
  });
}

export function saveSessionChanges(
  id: SessionId,
  input: SessionChangesInput,
  context: EditContext,
): Promise<Exclude<EditSessionResult, { readonly status: "idle" }>> {
  return store.change(async (writer) => {
    const session = await readSession(writer, id);
    if (session === undefined) return { status: "missing" };
    const edited = editSession(session, input, context);
    if (!edited.ok) return { status: "invalid", fieldErrors: edited.fieldErrors };
    await saveSession(writer, edited.session);
    return { status: "saved" };
  });
}

export function cancelSession(
  id: SessionId,
  now: Date,
): Promise<{ readonly ok: true; readonly session: Session } | { readonly ok: false; readonly reason: "missing" | "already-cancelled" | "started" }> {
  return store.change(async (writer) => {
    const session = await readSession(writer, id);
    if (session === undefined) return { ok: false, reason: "missing" };
    const cancelled = cancelSessionAt(session, now);
    if (!cancelled.ok) return cancelled;
    await saveSession(writer, cancelled.session);
    return cancelled;
  });
}

async function saveSession(writer: Writer, session: Session): Promise<void> {
  const sessions = await writer.read(SESSIONS);
  await writer.write(
    SESSIONS,
    sessions.map((existing) => (existing.id === session.id ? session : existing)),
  );
}
