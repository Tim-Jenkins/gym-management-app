import { SessionBookingsSection, submitSessionChanges } from "@/features/bookings";
import { EditSessionPage } from "@/features/sessions";
import { requireStaff } from "@/features/staff";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { readonly params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  return (
    <>
      <EditSessionPage id={id} saveChanges={submitSessionChanges} />
      <SessionBookingsSection sessionId={id} />
    </>
  );
}
