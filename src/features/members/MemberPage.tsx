import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { currentMembership, formatDate, formatStudioDate, membershipStatus, studioDate } from "./model";
import { getMember } from "./server/repository";
import { planLabel } from "./ui/planLabel";
import { StartMembershipForm } from "./ui/StartMembershipForm";
import { SwitchPlanForm } from "./ui/SwitchPlanForm";

export async function MemberPage({ id, endMembership }: { readonly id: string; readonly endMembership: ReactNode }) {
  const member = await getMember(id);
  if (member === undefined) notFound();
  const now = new Date();
  const today = studioDate(now);
  const current = currentMembership(member, today);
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
        {member.membership !== null && member.membership.lastDay !== null && (
          <>
            <dt>Last day</dt>
            <dd data-testid="member-last-day">{formatDate(member.membership.lastDay)}</dd>
          </>
        )}
        <dt>Status</dt>
        <dd data-testid="member-status">{membershipStatus(member, now)}</dd>
        <dt>Joined</dt>
        <dd data-testid="member-joined">{formatStudioDate(new Date(member.joinedAt))}</dd>
      </dl>
      <section aria-labelledby="membership-heading">
        <h2 id="membership-heading">Membership</h2>
        {current === null ? (
          <StartMembershipForm memberId={member.id} today={today} />
        ) : (
          <>
            <SwitchPlanForm memberId={member.id} to={current.plan === "monthly" ? "annual" : "monthly"} />
            {endMembership}
          </>
        )}
      </section>
    </main>
  );
}
