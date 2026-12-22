import { studioDate } from "./model";
import { listMembers } from "./server/repository";
import { AddMemberForm } from "./ui/AddMemberForm";
import { MemberList } from "./ui/MemberList";

export async function MembersPage() {
  const members = await listMembers();
  const now = new Date();
  return (
    <main>
      <h1>Members</h1>
      <AddMemberForm today={studioDate(now)} />
      <MemberList members={members} now={now} />
    </main>
  );
}
