import Link from "next/link";
import { DemoDataSection } from "@/features/demo-data";
import { requireStaff } from "@/features/staff";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  await requireStaff();
  return (
    <main>
      <h1>Gym Management</h1>
      <nav aria-label="Portals">
        <a href="/members">Staff portal</a>
        <a href="/portal">Member portal</a>
      </nav>
      <p>
        Start with <Link href="/members">your members</Link>.
      </p>
      <DemoDataSection />
    </main>
  );
}
