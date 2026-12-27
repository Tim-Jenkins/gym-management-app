import { listMembers } from "@/features/members";
import { findSession, hasStarted, isCancelled, SessionId } from "@/features/sessions";
import { bookedCount, entitlementLabel, isBooked, statusLabel, waitingFor, waitlistRemovalReason } from "./model";
import { listSessionBookings, listSessionWaitlist } from "./server/repository";
import { BookMemberForm } from "./ui/BookMemberForm";
import { CancelBookingButton } from "./ui/CancelBookingButton";
import { CancelSessionButton } from "./ui/CancelSessionButton";
import { JoinWaitlistForm } from "./ui/JoinWaitlistForm";
import { LeaveWaitlistButton } from "./ui/LeaveWaitlistButton";

export async function SessionBookingsSection({ sessionId }: { readonly sessionId: string }) {
  const id = SessionId.safeParse(sessionId);
  const session = id.success ? await findSession(id.data) : undefined;
  if (session === undefined) return null;
  const [bookings, waitlist, members] = await Promise.all([listSessionBookings(session.id), listSessionWaitlist(session.id), listMembers()]);
  const names = new Map<string, string>(members.map((member) => [member.id, member.name]));
  const nameOf = (memberId: string) => names.get(memberId) ?? "Unknown member";
  const choices = members.map((member) => ({ id: member.id, name: member.name })).sort((a, b) => a.name.localeCompare(b.name));
  const waiting = waitingFor(waitlist, session.id);
  const removed = waitlist.filter((entry) => entry.status === "removed-no-entitlement");
  const open = !isCancelled(session) && !hasStarted(session, new Date());
  return (
    <section aria-labelledby="bookings-heading">
      <h2 id="bookings-heading">Bookings</h2>
      <p>
        <strong data-testid="booked-count">{`${String(bookedCount(bookings, session.id))} of ${String(session.capacity)} booked`}</strong>
      </p>
      {open ? (
        <>
          <BookMemberForm sessionId={session.id} members={choices} />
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
              const name = nameOf(booking.memberId);
              return (
                <tr key={booking.id} data-testid="booking-row">
                  <td>{name}</td>
                  <td data-testid="booking-entitlement">{entitlementLabel(booking)}</td>
                  <td data-testid="booking-status">{statusLabel[booking.status]}</td>
                  <td>{open && isBooked(booking) && <CancelBookingButton bookingId={booking.id} memberName={name} />}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <h3 id="waitlist-heading">Waitlist</h3>
      {open && <JoinWaitlistForm sessionId={session.id} members={choices} />}
      {waiting.length === 0 ? (
        <p data-testid="waitlist-empty">No one is waiting.</p>
      ) : (
        <ol aria-labelledby="waitlist-heading" className="waitlist">
          {waiting.map((entry, index) => (
            <li key={entry.id}>
              <span data-testid="waitlist-entry">{`${String(index + 1)}. ${nameOf(entry.memberId)}`}</span>
              <LeaveWaitlistButton entryId={entry.id} memberName={nameOf(entry.memberId)} />
            </li>
          ))}
        </ol>
      )}
      {removed.length > 0 && (
        <>
          <h4 id="waitlist-removed-heading">Removed from the waitlist</h4>
          <ul aria-labelledby="waitlist-removed-heading">
            {removed.map((entry) => (
              <li key={entry.id} data-testid="waitlist-removed">{`${nameOf(entry.memberId)}: ${waitlistRemovalReason}`}</li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
