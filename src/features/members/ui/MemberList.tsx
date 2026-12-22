import Link from "next/link";
import { formatDate, memberCountLabel, membershipStatus, studioDate, type Member } from "../model";
import { planLabel } from "./planLabel";

export function MemberList({ members, now }: { readonly members: readonly Member[]; readonly now: Date }) {
  if (members.length === 0) {
    return <p data-testid="members-empty">No members yet. Add the first one above.</p>;
  }
  return (
    <>
      <p data-testid="members-count">{memberCountLabel(members.length)}</p>
      <table aria-label="Members">
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Email</th>
            <th scope="col">Membership</th>
            <th scope="col">Start date</th>
            <th scope="col">Status</th>
            <th scope="col">Joined</th>
          </tr>
        </thead>
        <tbody>
          {members.map((member) => (
            <tr key={member.id} data-testid="member-row">
              <td>
                <Link href={`/members/${member.id}`}>{member.name}</Link>
              </td>
              <td>{member.email}</td>
              <td data-testid="member-membership">
                {member.membership === null ? "No membership" : planLabel[member.membership.plan]}
              </td>
              <td data-testid="member-start-date">
                {member.membership === null ? "" : formatDate(member.membership.startsOn)}
              </td>
              <td data-testid="member-status">{membershipStatus(member, now)}</td>
              <td data-testid="member-joined">{studioDate(new Date(member.joinedAt))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
