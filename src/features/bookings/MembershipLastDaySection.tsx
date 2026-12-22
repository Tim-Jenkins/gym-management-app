import { currentMembership, getMember, studioDate } from "@/features/members";
import { membershipBookingDates } from "./server/operations";
import { MembershipLastDayForm } from "./ui/MembershipLastDayForm";
import { RemoveLastDayButton } from "./ui/RemoveLastDayButton";

export async function MembershipLastDaySection({ memberId }: { readonly memberId: string }) {
  const member = await getMember(memberId);
  const today = studioDate(new Date());
  const membership = member === undefined ? null : currentMembership(member, today);
  if (member === undefined || membership === null) return null;
  const sessionDates = await membershipBookingDates(member.id);
  const earliest = membership.startsOn > today ? membership.startsOn : today;
  return (
    <>
      <MembershipLastDayForm
        memberId={member.id}
        earliest={earliest}
        lastDay={membership.lastDay}
        sessionDates={sessionDates}
      />
      {membership.lastDay !== null && <RemoveLastDayButton memberId={member.id} />}
    </>
  );
}
