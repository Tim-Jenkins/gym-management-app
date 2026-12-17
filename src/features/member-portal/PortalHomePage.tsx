import { requireMember } from "./server/signed-in-member";

export async function PortalHomePage() {
  const member = await requireMember();
  return (
    <main>
      <h1>Home</h1>
      <p>Signed in as {member.name}</p>
    </main>
  );
}
