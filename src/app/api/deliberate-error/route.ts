export const dynamic = "force-dynamic";

export function GET(): Response {
  if (process.env["VERCEL_ENV"] !== "preview") return new Response("Not found", { status: 404 });
  throw new Error(`Deliberate error to check error reporting on ${process.env["VERCEL_URL"] ?? "this preview"}`);
}
