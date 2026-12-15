import { readEnv } from "@/lib/server/env";

export const dynamic = "force-dynamic";

export function GET() {
  const env = readEnv();
  const exposeDataDir = process.env.NODE_ENV !== "production";
  return Response.json({ ok: true, buildId: env.buildId, ...(exposeDataDir ? { dataDir: env.dataDir } : {}) });
}
