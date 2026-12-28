// The staff portal needs a signed-in staff account. Journeys get one the way a new studio does:
// run `npm run create-first-staff` against the run's database, open its setup link, set a password, sign in.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../../..");
const COMMAND = path.join(ROOT, "scripts/create-first-staff.mjs");

export const STAFF = { name: "Fran Front-Desk", email: "fran@studio.example", password: "staff-journey-password" };

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

// Runs the first-staff command and returns its exit status, output and the setup link's path (if it printed one).
export function createFirstStaff(databaseUrl, { name = STAFF.name, email = STAFF.email } = {}) {
  expect(typeof databaseUrl === "string" && databaseUrl.length > 0, "the journey has no databaseUrl; run it with `npm run verify`");
  const ran = spawnSync(process.execPath, [COMMAND, "--name", name, "--email", email], {
    cwd: ROOT,
    encoding: "utf8",
    env: { PATH: process.env.PATH, DATABASE_URL: databaseUrl },
  });
  const setupPath = /https?:\/\/[^/\s]+(\/setup\/[\w-]+)/.exec(ran.stdout)?.[1];
  return { status: ran.status, stdout: ran.stdout, stderr: ran.stderr, setupPath };
}

// Opens a setup link and sets the password; waits for "Your password is set."
export async function setPasswordWithLink(page, baseUrl, setupPath, password) {
  await page.goto(`${baseUrl}${setupPath}`);
  const form = page.getByRole("form", { name: "Set your password" });
  await form.getByLabel("New password").fill(password);
  await form.getByRole("button", { name: "Set password" }).click();
  await page.getByRole("status").filter({ hasText: "Your password is set." }).waitFor();
}

export async function signInAsStaffWith(page, baseUrl, { email, password }) {
  await page.goto(`${baseUrl}/sign-in`);
  const form = page.getByRole("form", { name: "Staff sign in" });
  await form.getByLabel("Email").fill(email);
  await form.getByLabel("Password").fill(password);
  await form.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(`${baseUrl}/`).catch(async () => {
    const alerts = await page.getByRole("alert").allTextContents();
    throw new Error(`signing in to the staff portal as ${email} did not land on / (at ${page.url()}, alerts ${JSON.stringify(alerts)})`);
  });
}

// Creates the first staff account with the command, sets its password through the setup link, and signs in.
export async function signInAsStaff({ page, baseUrl, databaseUrl }) {
  const created = createFirstStaff(databaseUrl);
  expect(created.status === 0 && created.setupPath !== undefined, `create-first-staff failed (exit ${created.status}): ${created.stderr}${created.stdout}`);
  await setPasswordWithLink(page, baseUrl, created.setupPath, STAFF.password);
  await signInAsStaffWith(page, baseUrl, STAFF);
  await page.getByRole("form", { name: "Staff account" }).getByText(`Signed in as ${STAFF.name}`).waitFor();
  return STAFF;
}
