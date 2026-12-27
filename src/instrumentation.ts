export async function register(): Promise<void> {
  if (process.env["NEXT_RUNTIME"] !== "nodejs") return;
  const { checkEnvAtStartup } = await import("@/lib/server/env");
  checkEnvAtStartup();
}
