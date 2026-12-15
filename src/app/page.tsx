import Link from "next/link";

export default function HomePage() {
  return (
    <main>
      <h1>Gym Management</h1>
      <p>
        Start with <Link href="/members">your members</Link>.
      </p>
    </main>
  );
}
