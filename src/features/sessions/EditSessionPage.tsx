import Link from "next/link";
import { notFound } from "next/navigation";
import { ClassTypeId, findClassType } from "@/features/class-types";
import { formatEnd, formatStart, hasStarted, SessionId, sessionEndsAt, sessionStartsAt, toWallClock } from "./model";
import { findSession } from "./server/repository";
import { EditSessionForm } from "./ui/EditSessionForm";

export async function EditSessionPage({ id }: { readonly id: string }) {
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
      <EditSessionForm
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
