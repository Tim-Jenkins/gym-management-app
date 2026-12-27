import { databaseIsReachable } from "@/lib/server/database";
import { readEnv } from "@/lib/server/env";
import { studioTimeZone } from "@/lib/studio-time";

export const dynamic = "force-dynamic";

export async function GET() {
  const env = readEnv();
  const database = await databaseIsReachable();
  return Response.json(
    { ok: database, buildId: env.buildId, studioTimeZone: studioTimeZone(), database: database ? "reachable" : "unreachable" },
    { status: database ? 200 : 503 },
  );
}
