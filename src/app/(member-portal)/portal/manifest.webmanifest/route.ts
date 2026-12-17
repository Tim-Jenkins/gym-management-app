import { portalManifest } from "@/features/member-portal";

export function GET(): Response {
  return Response.json(portalManifest(), { headers: { "Content-Type": "application/manifest+json" } });
}
