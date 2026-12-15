import Link from "next/link";

export type SessionRow = {
  readonly id: string;
  readonly classTypeName: string;
  readonly starts: string;
  readonly ends: string;
  readonly coach: string;
  readonly capacity: number;
  readonly cancelled: boolean;
};

export function SessionList({ sessions }: { readonly sessions: readonly SessionRow[] }) {
  if (sessions.length === 0) {
    return <p data-testid="sessions-empty">No sessions scheduled yet.</p>;
  }
  return (
    <table aria-label="Schedule">
      <thead>
        <tr>
          <th scope="col">Class type</th>
          <th scope="col">Starts</th>
          <th scope="col">Ends</th>
          <th scope="col">Coach</th>
          <th scope="col">Capacity</th>
          <th scope="col">Status</th>
          <th scope="col">Actions</th>
        </tr>
      </thead>
      <tbody>
        {sessions.map((session) => (
          <tr key={session.id} data-testid="session-row">
            <td>{session.classTypeName}</td>
            <td>{session.starts}</td>
            <td>{session.ends}</td>
            <td>{session.coach}</td>
            <td>{session.capacity}</td>
            <td data-testid="session-status">{session.cancelled ? "Cancelled" : "Scheduled"}</td>
            <td>
              <Link href={`/sessions/${session.id}`}>Edit</Link>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
