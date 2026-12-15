import Link from "next/link";
import { listClassTypes } from "@/features/class-types";
import { formatEnd, formatStart, isCancelled, sessionEndsAt, sessionStartsAt } from "./model";
import { listSessions } from "./server/repository";
import { ScheduleSessionForm } from "./ui/ScheduleSessionForm";
import { SessionList } from "./ui/SessionList";

export async function SessionsPage() {
  const [classTypes, sessions] = await Promise.all([listClassTypes(), listSessions()]);
  const classTypeNames = new Map<string, string>(classTypes.map((classType) => [classType.id, classType.name]));
  const rows = sessions.map((session) => ({
    id: session.id,
    classTypeName: classTypeNames.get(session.classTypeId) ?? "Unknown class type",
    starts: formatStart(sessionStartsAt(session)),
    ends: formatEnd(sessionStartsAt(session), sessionEndsAt(session)),
    coach: session.coach,
    capacity: session.capacity,
    cancelled: isCancelled(session),
  }));
  return (
    <main>
      <h1>Sessions</h1>
      {classTypes.length === 0 ? (
        <p data-testid="sessions-need-class-type">
          Sessions are scheduled from a class type. <Link href="/class-types">Add a class type</Link> first.
        </p>
      ) : (
        <ScheduleSessionForm
          classTypes={classTypes.map((classType) => ({ id: classType.id, name: classType.name, defaultCapacity: classType.defaultCapacity }))}
        />
      )}
      <SessionList sessions={rows} />
    </main>
  );
}
