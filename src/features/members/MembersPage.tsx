import { listMembers } from "./server/repository";
import { MemberList } from "./ui/MemberList";

export async function MembersPage() {
  const members = await listMembers();
  return (
    <main>
      <h1>Members</h1>
      <p>New members join by signing up in the member portal.</p>
      <MemberList members={members} now={new Date()} />
    </main>
  );
}
