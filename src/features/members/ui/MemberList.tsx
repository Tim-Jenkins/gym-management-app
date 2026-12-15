import { memberCountLabel, type Member } from "../model";

const planLabel = { monthly: "Monthly", annual: "Annual" } as const;

export function MemberList({ members }: { readonly members: readonly Member[] }) {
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
            <th scope="col">Plan</th>
            <th scope="col">Joined</th>
          </tr>
        </thead>
        <tbody>
          {members.map((member) => (
            <tr key={member.id} data-testid="member-row">
              <td>{member.name}</td>
              <td>{member.email}</td>
              <td>{planLabel[member.plan]}</td>
              <td>{member.joinedAt.slice(0, 10)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
