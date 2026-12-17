import { MembershipLastDaySection } from "@/features/bookings";
import { ClassPacksSection } from "@/features/class-packs";
import { MemberPage } from "@/features/members";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { readonly params: Promise<{ readonly id: string }> }) {
  const { id } = await params;
  return (
    <>
      <MemberPage id={id} endMembership={<MembershipLastDaySection memberId={id} />} />
      <ClassPacksSection memberId={id} />
    </>
  );
}
