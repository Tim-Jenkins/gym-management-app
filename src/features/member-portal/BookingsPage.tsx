import { entitlementLabel, memberBookings, readBookings, readWaitlist, statusLabel } from "@/features/bookings";
import { listClassTypes } from "@/features/class-types";
import { formatStart, isCancelled, listSessions, sessionStartsAt } from "@/features/sessions";
import { LATE_CONFIRMATION, PORTAL_BOOKINGS_PATH, waitlistPositionLabel } from "./model";
import { requireMember } from "./server/signed-in-member";
import { CancelOwnBookingForm } from "./ui/CancelOwnBookingForm";
import { LeaveWaitlistPlaceForm } from "./ui/LeaveWaitlistPlaceForm";

type ListedSession = {
  readonly id: string;
  readonly startsAt: Date;
  readonly capacity: number;
  readonly cancelled: boolean;
  readonly startsAtIso: string;
  readonly classTypeName: string;
  readonly coach: string;
};

function sessionLabel(session: ListedSession): string {
  return `${session.classTypeName} on ${formatStart(session.startsAt)}`;
}

function SessionSummary({ session }: { readonly session: ListedSession }) {
  return (
    <>
      <h3>{session.classTypeName}</h3>
      <p>
        <time dateTime={session.startsAtIso}>{formatStart(session.startsAt)}</time>
      </p>
      <p>{`Coach: ${session.coach}`}</p>
    </>
  );
}

export async function PortalBookingsPage() {
  const member = await requireMember();
  const [sessions, classTypes, bookings, waitlist] = await Promise.all([listSessions(), listClassTypes(), readBookings(), readWaitlist()]);
  const classTypeNames = new Map<string, string>(classTypes.map((classType) => [classType.id, classType.name]));
  const listed = sessions.map((session) => ({
    id: session.id,
    startsAt: sessionStartsAt(session),
    capacity: session.capacity,
    cancelled: isCancelled(session),
    startsAtIso: session.startsAt,
    classTypeName: classTypeNames.get(session.classTypeId) ?? "Class",
    coach: session.coach,
  }));
  const mine = memberBookings(member.id, listed, bookings, waitlist, new Date());
  return (
    <main>
      <h1>My bookings</h1>
      <section aria-labelledby="upcoming-heading">
        <h2 id="upcoming-heading">Upcoming</h2>
        {mine.upcoming.length === 0 ? (
          <p data-testid="my-bookings-empty">No upcoming bookings.</p>
        ) : (
          <ul className="bookings-list" aria-labelledby="upcoming-heading">
            {mine.upcoming.map(({ booking, session }) => (
              <li key={booking.id} data-testid="my-booking">
                <SessionSummary session={session} />
                <p data-testid="my-booking-paid">{entitlementLabel(booking)}</p>
                <CancelOwnBookingForm bookingId={booking.id} sessionLabel={sessionLabel(session)} lateConfirmation={LATE_CONFIRMATION} keepHref={PORTAL_BOOKINGS_PATH} />
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby="waitlist-heading">
        <h2 id="waitlist-heading">Waitlist</h2>
        {mine.waiting.length === 0 ? (
          <p data-testid="my-waitlist-empty">{"You're not on any waitlists."}</p>
        ) : (
          <ul className="bookings-list" aria-labelledby="waitlist-heading">
            {mine.waiting.map(({ entry, session, position }) => (
              <li key={entry.id} data-testid="my-waitlist-place">
                <SessionSummary session={session} />
                <p data-testid="my-waitlist-position">{waitlistPositionLabel(position)}</p>
                <LeaveWaitlistPlaceForm entryId={entry.id} sessionLabel={sessionLabel(session)} />
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby="past-heading">
        <h2 id="past-heading">Past and cancelled</h2>
        {mine.past.length === 0 ? (
          <p data-testid="past-bookings-empty">No past or cancelled bookings.</p>
        ) : (
          <ul className="bookings-list" aria-labelledby="past-heading">
            {mine.past.map(({ booking, session }) => (
              <li key={booking.id} data-testid="past-booking">
                <SessionSummary session={session} />
                <p data-testid="past-booking-status">{statusLabel[booking.status]}</p>
                <p data-testid="past-booking-paid">{entitlementLabel(booking)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
