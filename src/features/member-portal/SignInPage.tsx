import { listMembers } from "@/features/members";
import { signIn } from "./server/actions";

export async function SignInPage() {
  const members = [...(await listMembers())].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <main>
      <h1 id="who-are-you">Who are you?</h1>
      {members.length === 0 ? (
        <p>No members yet. Ask the front desk to add you.</p>
      ) : (
        <form action={signIn} aria-labelledby="who-are-you" className="member-choices">
          {members.map((member) => (
            <button key={member.id} type="submit" name="memberId" value={member.id}>
              {member.name}
            </button>
          ))}
        </form>
      )}
    </main>
  );
}
