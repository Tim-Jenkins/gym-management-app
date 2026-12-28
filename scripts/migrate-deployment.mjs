import { pathToFileURL } from "node:url";
import { describeMigration, migrate } from "./database.mjs";

const DEPLOYED_ENVIRONMENTS = ["production", "preview"];

export function deploymentMigration(env) {
  if (env.VERCEL !== "1") return { action: "skip", reason: "not a Vercel build, so no deployed database is touched" };
  const environment = env.VERCEL_ENV ?? "unknown";
  if (!DEPLOYED_ENVIRONMENTS.includes(environment)) return { action: "skip", reason: `a ${environment} build, not a preview or production deployment` };
  const url = env.DATABASE_URL_UNPOOLED || env.DATABASE_URL;
  if (url) return { action: "migrate", environment, url };
  if (environment === "preview") {
    return { action: "skip", reason: "this preview has no DATABASE_URL_UNPOOLED or DATABASE_URL. Previews get their own database from the Neon integration's preview branches; check they are enabled in Vercel" };
  }
  return { action: "fail", reason: "this production build has no DATABASE_URL_UNPOOLED or DATABASE_URL, so its database can't be migrated" };
}

function errorMessage(error) {
  if (error instanceof TypeError && "input" in error) return "the database URL is not a valid URL";
  if (!(error instanceof Error)) return String(error);
  return error.cause instanceof Error ? `${error.message}\n${error.cause.message}` : error.message;
}

async function main() {
  const plan = deploymentMigration(process.env);
  if (plan.action === "skip") {
    process.stdout.write(`migrate-deployment: skipped: ${plan.reason}\n`);
    return;
  }
  if (plan.action === "fail") {
    process.stderr.write(`migrate-deployment: ${plan.reason}. The deploy stops here; the previous deployment keeps serving.\n`);
    process.exit(1);
  }
  try {
    const { hostname, pathname } = new URL(plan.url);
    process.stdout.write(`migrate-deployment: ${plan.environment} deployment: migrating the database at ${hostname}${pathname}\n`);
    process.stdout.write(`migrate-deployment: ${describeMigration(await migrate(plan.url))}\n`);
  } catch (error) {
    process.stderr.write(`migrate-deployment: migration failed: ${errorMessage(error)}\n`);
    process.stderr.write("migrate-deployment: the deploy stops here; the previous deployment keeps serving.\n");
    process.exit(1);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main();
