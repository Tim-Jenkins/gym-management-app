// Creates the first staff account and prints its setup link. Refuses once any staff account exists:
// after that, staff create staff accounts in the staff portal (/staff).
// The account and its link match what the staff feature writes (src/features/staff/server/repository.ts):
// a setup link is stored only as the SHA-256 of its token and expires after 7 days.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import { withClient } from "./database.mjs";

const SETUP_LINK_LIFETIME_DAYS = 7;
const USAGE = 'usage: DATABASE_URL=<postgres url> npm run create-first-staff -- --name "Jo Coach" --email jo@example.com';

function fail(message) {
  process.stderr.write(`create-first-staff: ${message}\n`);
  process.exit(1);
}

function readArguments() {
  try {
    const { values } = parseArgs({ options: { name: { type: "string" }, email: { type: "string" } } });
    const name = values.name?.trim() ?? "";
    const email = values.email?.trim().toLowerCase() ?? "";
    if (name === "" || name.length > 120 || name.includes("\u0000")) fail(`give a name of 1 to 120 characters.\n${USAGE}`);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(`give a valid email.\n${USAGE}`);
    return { name, email };
  } catch (error) {
    fail(`${error.message}\n${USAGE}`);
  }
}

// The same address the app uses (readAppUrl in src/lib/server/env.ts): BETTER_AUTH_URL, else the Vercel
// deployment's own address, else the local dev server.
function appUrl() {
  const { BETTER_AUTH_URL, VERCEL_BRANCH_URL, VERCEL_URL } = process.env;
  if (BETTER_AUTH_URL !== undefined) {
    const parsed = URL.parse(BETTER_AUTH_URL);
    if (parsed === null || !["https:", "http:"].includes(parsed.protocol)) fail("BETTER_AUTH_URL must be the app's public address, starting with https:// (or http://), such as https://gym.example.com.");
    return parsed.origin;
  }
  const vercelHost = VERCEL_BRANCH_URL ?? VERCEL_URL;
  return vercelHost === undefined ? "http://localhost:3000" : `https://${vercelHost}`;
}

const base = appUrl();
const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!url) fail(`set DATABASE_URL (or DATABASE_URL_UNPOOLED) to the database, migrated with \`npm run db:migrate\`.\n${USAGE}`);
const { name, email } = readArguments();

const token = randomBytes(32).toString("base64url");
const now = new Date();
const expiresAt = new Date(now.getTime() + SETUP_LINK_LIFETIME_DAYS * 24 * 60 * 60 * 1000);

const outcome = await withClient(url, async (client) => {
  await client.query("begin");
  try {
    await client.query("lock table accounts, staff_setup_links in share row exclusive mode");
    const staff = await client.query("select email from accounts where kind = 'staff' limit 1");
    if (staff.rowCount > 0) {
      await client.query("rollback");
      return { refused: "a staff account already exists. Staff create new staff accounts in the staff portal, under Staff." };
    }
    const taken = await client.query("select 1 from accounts where email = $1", [email]);
    if (taken.rowCount > 0) {
      await client.query("rollback");
      return { refused: `${email} already has an account. Use a different email for the staff account.` };
    }
    const accountId = randomUUID();
    await client.query(
      "insert into accounts (id, name, email, email_verified, created_at, updated_at, kind) values ($1, $2, $3, false, $4, $4, 'staff')",
      [accountId, name, email, now],
    );
    await client.query("insert into staff_setup_links (id, account_id, token_hash, expires_at, created_at) values ($1, $2, $3, $4, $5)", [
      randomUUID(),
      accountId,
      createHash("sha256").update(token).digest("hex"),
      expiresAt,
      now,
    ]);
    await client.query("commit");
    return { created: true };
  } catch (error) {
    await client.query("rollback");
    throw error;
  }
});

if (outcome.refused) fail(outcome.refused);
process.stdout.write(
  `create-first-staff: created a staff account for ${name} <${email}>.\n` +
    `Setup link (works once, expires ${expiresAt.toISOString()}):\n${base}/setup/${token}\n` +
    `Open it to set the password, then sign in at ${base}/sign-in. Set BETTER_AUTH_URL to change the address in the link.\n`,
);
