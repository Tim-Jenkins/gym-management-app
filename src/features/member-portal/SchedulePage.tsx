import { readBookings, readWaitlist } from "@/features/bookings";
import { listClassTypes } from "@/features/class-types";
import { formatStart, isCancelled, listSessions, sessionStartsAt } from "@/features/sessions";
import { isUpcoming, scheduleAvailability, type YourPlace } from "./model";
import { requireMember } from "./server/signed-in-member";
import { ScheduleChoiceForm } from "./ui/ScheduleChoiceForm";

function yourPlaceLabel(place: YourPlace): string | undefined {
  switch (place.kind) {
    case "booked":
      return "You're booked";
    case "waiting":
      return `You're on the waitlist, position ${String(place.position)}`;
    case "none":
      return undefined;
  }
}

export async function PortalSchedulePage() {
  const member = await requireMember();
  const [sessions, classTypes, bookings, waitlist] = await Promise.all([listSessions(), listClassTypes(), readBookings(), readWaitlist()]);
  const classTypeNames = new Map<string, string>(classTypes.map((classType) => [classType.id, classType.name]));
  const now = new Date();
  const upcoming = sessions
    .map((session) => ({ session, facts: { id: session.id, startsAt: sessionStartsAt(session), capacity: session.capacity, cancelled: isCancelled(session) } }))
    .filter(({ facts }) => isUpcoming(facts, now));
  return (
    <main>
      <h1>Schedule</h1>
      {upcoming.length === 0 ? (
        <p data-testid="schedule-empty">No sessions coming up. Check back soon.</p>
      ) : (
        <ul className="schedule" aria-label="Upcoming sessions">
          {upcoming.map(({ session, facts }) => {
            const classTypeName = classTypeNames.get(session.classTypeId) ?? "Class";
            const starts = formatStart(facts.startsAt);
            const { availability, yourPlace, offer } = scheduleAvailability(facts, member.id, bookings, waitlist, now);
            const place = yourPlaceLabel(yourPlace);
            return (
              <li key={session.id} data-testid="schedule-session">
                <h2>{classTypeName}</h2>
                <p>
                  <time dateTime={session.startsAt}>{starts}</time>
                </p>
                <p>{`Coach: ${session.coach}`}</p>
                <p data-testid="schedule-availability">{availability}</p>
                {place !== undefined && <p data-testid="schedule-your-place">{place}</p>}
                <ScheduleChoiceForm sessionId={session.id} offer={offer} sessionLabel={`${classTypeName} on ${starts}`} />
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
