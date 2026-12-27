import { MembershipLastDaySection } from "@/features/bookings";
import { ClassPacksSection } from "@/features/class-packs";
import { MemberPage } from "@/features/members";
import { requireStaff } from "@/features/staff";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { readonly params: Promise<{ readonly id: string }> }) {
  await requireStaff();
  const { id } = await params;
  return (
    <>
      <MemberPage id={id} endMembership={<MembershipLastDaySection memberId={id} />} />
      <ClassPacksSection memberId={id} />
    </>
  );
}
