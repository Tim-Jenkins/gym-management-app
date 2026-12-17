import { ClassPacksSection } from "@/features/class-packs";
import { MemberPage } from "@/features/members";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { readonly params: Promise<{ readonly id: string }> }) {
  const { id } = await params;
  return (
    <>
      <MemberPage id={id} />
      <ClassPacksSection memberId={id} />
    </>
  );
}
