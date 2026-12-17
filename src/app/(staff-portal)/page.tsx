import Link from "next/link";
import { DemoDataSection } from "@/features/demo-data";

export const dynamic = "force-dynamic";

export default function HomePage() {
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
