import Link from "next/link";
import { DemoDataSection } from "@/features/demo-data";

export const dynamic = "force-dynamic";

export default function HomePage() {
  return (
    <main>
      <h1>Gym Management</h1>
      <p>
        Start with <Link href="/members">your members</Link>.
      </p>
      <DemoDataSection />
    </main>
  );
}
