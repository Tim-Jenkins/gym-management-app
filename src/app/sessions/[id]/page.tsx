import { EditSessionPage } from "@/features/sessions";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { readonly params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <EditSessionPage id={id} />;
}
