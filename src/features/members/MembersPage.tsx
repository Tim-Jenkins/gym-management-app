import { listMembers } from "./server/repository";
import { AddMemberForm } from "./ui/AddMemberForm";
import { MemberList } from "./ui/MemberList";

export async function MembersPage() {
  const members = await listMembers();
  return (
    <main>
      <h1>Members</h1>
      <AddMemberForm />
      <MemberList members={members} />
    </main>
  );
}
