import Link from "next/link";
import { notFound } from "next/navigation";
import { formatDate, membershipStatus } from "./model";
import { getMember } from "./server/repository";
import { planLabel } from "./ui/planLabel";

export async function MemberPage({ id }: { readonly id: string }) {
  const member = await getMember(id);
  if (member === undefined) notFound();
  return (
    <main>
      <p>
        <Link href="/members">All members</Link>
      </p>
      <h1>{member.name}</h1>
      <dl aria-label="Member details">
        <dt>Email</dt>
        <dd data-testid="member-email">{member.email}</dd>
        <dt>Membership</dt>
        <dd data-testid="member-membership">{member.membership === null ? "No membership" : planLabel[member.membership.plan]}</dd>
        {member.membership !== null && (
          <>
            <dt>Start date</dt>
            <dd data-testid="member-start-date">{formatDate(member.membership.startsOn)}</dd>
          </>
        )}
        <dt>Status</dt>
        <dd data-testid="member-status">{membershipStatus(member, new Date())}</dd>
        <dt>Joined</dt>
        <dd>{formatDate(member.joinedAt.slice(0, 10))}</dd>
      </dl>
    </main>
  );
}
