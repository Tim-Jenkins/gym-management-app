import Link from "next/link";
import { notFound } from "next/navigation";
import { ClassTypeId, findClassType } from "@/features/class-types";
import { formatEnd, formatStart, hasStarted, isCancelled, SessionId, sessionEndsAt, sessionStartsAt, toWallClock } from "./model";
import { findSession } from "./server/repository";
import { EditSessionForm, type SaveSessionChanges } from "./ui/EditSessionForm";

export async function EditSessionPage({ id, saveChanges }: { readonly id: string; readonly saveChanges: SaveSessionChanges }) {
  const sessionId = SessionId.safeParse(id);
  const session = sessionId.success ? await findSession(sessionId.data) : undefined;
  if (session === undefined) notFound();
  const classType = await findClassType(ClassTypeId.parse(session.classTypeId));
  const startsAt = sessionStartsAt(session);
  return (
    <main>
      <h1>Edit session</h1>
      <p data-testid="session-summary">
        {classType?.name ?? "Unknown class type"}, {formatStart(startsAt)} to {formatEnd(startsAt, sessionEndsAt(session))}, capacity{" "}
        {session.capacity}
      </p>
      {isCancelled(session) && <p data-testid="session-cancelled">This session is cancelled.</p>}
      <EditSessionForm
        saveChanges={saveChanges}
        session={{
          id: session.id,
          coach: session.coach,
          startsAtWallClock: toWallClock(startsAt),
          capacity: session.capacity,
          started: hasStarted(session, new Date()),
        }}
      />
      <Link href="/sessions">Back to schedule</Link>
    </main>
  );
}
