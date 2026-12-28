import { MembersPage } from "@/features/members";
import { requireStaff } from "@/features/staff";

export const dynamic = "force-dynamic";

export default async function Page() {
  await requireStaff();
  return <MembersPage />;
}
