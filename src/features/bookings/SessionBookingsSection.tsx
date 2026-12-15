import { listMembers } from "@/features/members";
import { findSession, hasStarted, isCancelled, SessionId } from "@/features/sessions";
import { bookedCount, entitlementLabel, isBooked, statusLabel } from "./model";
import { listSessionBookings } from "./server/repository";
import { BookMemberForm } from "./ui/BookMemberForm";
import { CancelBookingButton } from "./ui/CancelBookingButton";
import { CancelSessionButton } from "./ui/CancelSessionButton";

export async function SessionBookingsSection({ sessionId }: { readonly sessionId: string }) {
  const id = SessionId.safeParse(sessionId);
  const session = id.success ? await findSession(id.data) : undefined;
  if (session === undefined) return null;
  const [bookings, members] = await Promise.all([listSessionBookings(session.id), listMembers()]);
  const names = new Map<string, string>(members.map((member) => [member.id, member.name]));
  const open = !isCancelled(session) && !hasStarted(session, new Date());
  return (
    <section aria-labelledby="bookings-heading">
      <h2 id="bookings-heading">Bookings</h2>
      <p>
        <strong data-testid="booked-count">{`${String(bookedCount(bookings, session.id))} of ${String(session.capacity)} booked`}</strong>
      </p>
      {open ? (
        <>
          <BookMemberForm
            sessionId={session.id}
            members={members.map((member) => ({ id: member.id, name: member.name })).sort((a, b) => a.name.localeCompare(b.name))}
          />
          <CancelSessionButton sessionId={session.id} />
        </>
      ) : (
        <p data-testid="booking-closed">
          {isCancelled(session) ? "This session is cancelled, so no one can be booked into it." : "This session has started, so no one can be booked into it."}
        </p>
      )}
      {bookings.length === 0 ? (
        <p data-testid="bookings-empty">No bookings yet.</p>
      ) : (
        <table aria-label="Bookings">
          <thead>
            <tr>
              <th scope="col">Member</th>
              <th scope="col">Entitlement</th>
              <th scope="col">Status</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {bookings.map((booking) => {
              const name = names.get(booking.memberId) ?? "Unknown member";
              return (
                <tr key={booking.id} data-testid="booking-row">
                  <td>{name}</td>
                  <td data-testid="booking-entitlement">{entitlementLabel(booking)}</td>
                  <td data-testid="booking-status">{statusLabel[booking.status]}</td>
                  <td>{isBooked(booking) && <CancelBookingButton bookingId={booking.id} memberName={name} />}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
