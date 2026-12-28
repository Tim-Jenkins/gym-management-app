import { ClassTypesPage } from "@/features/class-types";
import { requireStaff } from "@/features/staff";

export const dynamic = "force-dynamic";

export default async function Page() {
  await requireStaff();
  return <ClassTypesPage />;
}
