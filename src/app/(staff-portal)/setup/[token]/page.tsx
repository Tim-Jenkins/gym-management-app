import type { Metadata } from "next";
import { SetupPasswordPage } from "@/features/staff";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { referrer: "no-referrer", robots: { index: false } };

export default async function Page({ params }: { readonly params: Promise<{ readonly token: string }> }) {
  const { token } = await params;
  return <SetupPasswordPage token={token} />;
}
