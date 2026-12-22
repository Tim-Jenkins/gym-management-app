import { listClassPacks, remainingCredits } from "@/features/class-packs";
import { currentMembership, formatDate, formatStudioDate, studioDate } from "@/features/members";
import { creditsLeftLabel, LAST_DAY_CONFIRMATION, planName, PORTAL_MEMBERSHIP_PATH, REMOVE_LAST_DAY } from "./model";
import { requireMember } from "./server/signed-in-member";
import { BuyClassPackForm } from "./ui/BuyClassPackForm";
import { OwnLastDayForm } from "./ui/OwnLastDayForm";
import { StartOwnMembershipForm } from "./ui/StartOwnMembershipForm";
import { SwitchOwnPlanForm } from "./ui/SwitchOwnPlanForm";

export async function PortalMembershipPage() {
  const member = await requireMember();
  const today = studioDate(new Date());
  const membership = currentMembership(member, today);
  const packs = await listClassPacks(member.id);
  const other = membership?.plan === "monthly" ? "annual" : "monthly";
  return (
    <main>
      <h1>Membership</h1>
      <section aria-labelledby="your-membership-heading" className="membership">
        <h2 id="your-membership-heading">Your membership</h2>
        {membership === null ? (
          <>
            <p data-testid="portal-membership-none">No membership</p>
            {member.membership !== null && member.membership.lastDay !== null && <p>{`Your last membership ended on ${formatDate(member.membership.lastDay)}.`}</p>}
            <StartOwnMembershipForm today={today} />
          </>
        ) : (
          <>
            <dl aria-label="Your membership">
              <dt>Plan</dt>
              <dd data-testid="portal-membership-plan">{planName[membership.plan]}</dd>
              <dt>Start date</dt>
              <dd data-testid="portal-membership-start">{formatDate(membership.startsOn)}</dd>
              {membership.lastDay !== null && (
                <>
                  <dt>Last day</dt>
                  <dd data-testid="portal-membership-last-day">{formatDate(membership.lastDay)}</dd>
                </>
              )}
            </dl>
            <SwitchOwnPlanForm to={other} label={planName[other]} />
            <OwnLastDayForm
              lastDay={membership.lastDay}
              earliest={membership.startsOn > today ? membership.startsOn : today}
              confirmation={LAST_DAY_CONFIRMATION}
              removal={REMOVE_LAST_DAY}
              keepHref={PORTAL_MEMBERSHIP_PATH}
            />
          </>
        )}
      </section>
      <section aria-labelledby="class-packs-heading" className="membership">
        <h2 id="class-packs-heading">Class packs</h2>
        {packs.length === 0 ? (
          <p data-testid="portal-class-packs-empty">No class packs yet.</p>
        ) : (
          <ul className="bookings-list" aria-labelledby="class-packs-heading">
            {packs.map((pack) => (
              <li key={pack.id} data-testid="portal-class-pack">
                <p data-testid="portal-class-pack-left">{creditsLeftLabel(remainingCredits(pack), pack)}</p>
                <p>{`Bought ${formatStudioDate(new Date(pack.soldAt))}`}</p>
              </li>
            ))}
          </ul>
        )}
        <BuyClassPackForm />
      </section>
    </main>
  );
}
