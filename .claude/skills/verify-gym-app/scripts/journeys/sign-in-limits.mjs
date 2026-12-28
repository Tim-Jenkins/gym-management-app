import { withClient } from "../../../../../scripts/database.mjs";
import { PASSWORD, signIn, signOutIfSignedIn, signUp } from "./lib/members.mjs";
import { createFirstStaff, setPasswordWithLink, signInAsStaffWith, STAFF } from "./lib/staff.mjs";

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

const LIMITED = "Too many failed sign-ins. Wait 15 minutes, then try again.";
const MEMBER_REFUSED = "That email and password don't match an account.";
const STAFF_REFUSED = "That email and password don't match a staff account.";
const ADA = { name: "Ada Lovelace", email: "ada@example.com" };

const GUESSER = "203.0.113.7";
const ADA_AT_HOME = "198.51.100.4";
const STAFF_GUESSER = "203.0.113.8";

function fromClient(page, address) {
  return page.setExtraHTTPHeaders({ "x-forwarded-for": address });
}

function failures(evidence) {
  return evidence.readData("sign-in-failures");
}

async function waitForFailures(page, evidence, count, why) {
  for (let waited = 0; waited < 100; waited += 1) {
    if (failures(evidence).length === count) return;
    await page.waitForTimeout(100);
  }
  throw new Error(`${why}: expected ${count} stored sign-in failures, found ${JSON.stringify(failures(evidence))}`);
}

async function expectAlert(form, text, why) {
  await form.getByRole("alert").filter({ hasText: text }).waitFor({ timeout: 10_000 }).catch(async () => {
    throw new Error(`${why}: expected ${JSON.stringify(text)}, got ${JSON.stringify(await form.getByRole("alert").allTextContents())}`);
  });
}

// The form resets when an action returns, so fill it only once the last submission has settled.
async function submit(form, email, password) {
  await form.getByRole("button", { name: "Sign in", exact: true }).waitFor();
  await form.page().waitForTimeout(100);
  await form.getByLabel("Email").fill(email);
  await form.getByLabel("Password").fill(password);
  await form.getByRole("button", { name: "Sign in" }).click();
}

async function guessUntilLimited({ page, evidence, form, email, password, refused }) {
  const before = failures(evidence).length;
  for (let guess = 1; guess <= 5; guess += 1) {
    await submit(form, email, `wrong-guess-${guess}`);
    await waitForFailures(page, evidence, before + guess, `wrong guess ${guess} for ${email}`);
    await expectAlert(form, refused, `wrong guess ${guess} for ${email}`);
  }
  await submit(form, email, password);
  await expectAlert(form, LIMITED, `the right password for ${email} after 5 wrong ones`);
  expect(failures(evidence).length === before + 5, `a limited sign-in for ${email} was stored as another failure: ${JSON.stringify(failures(evidence))}`);
}

function sessionsOf(evidence, email) {
  const account = evidence.readData("accounts").find((candidate) => candidate.email === email);
  return evidence.readData("account-sessions").filter((session) => session.accountId === account?.id);
}

async function ageEveryFailure(databaseUrl, minutes) {
  await withClient(databaseUrl, (client) => client.query(`update sign_in_failures set failed_at = failed_at - make_interval(mins => $1)`, [minutes]));
}

export default {
  description:
    "Limits password guessing: 5 wrong passwords for one email from one client refuse even the right password there with 'Too many failed sign-ins', for a member, an email with no account (same message) and staff; refused attempts aren't stored as failures; the same member signs in from another client meanwhile; once the failures are 15 minutes old the right password works from the guessing client again and the failures are gone.",
  covers: ["src/lib/server/sign-in-limit.ts", "src/lib/sign-in-limit.ts", "src/features/member-portal/server/actions.ts", "src/features/staff/server/actions.ts", "src/lib/server/schema.ts"],
  async run({ page, baseUrl, databaseUrl, evidence }) {
    await signUp(page, baseUrl, evidence, ADA);
    expect(failures(evidence).length === 0, `run should start with no sign-in failures, found ${JSON.stringify(failures(evidence))}`);

    await fromClient(page, GUESSER);
    await page.goto(`${baseUrl}/portal`);
    const memberForm = page.getByRole("form", { name: "Sign in" });
    await guessUntilLimited({ page, evidence, form: memberForm, email: ADA.email, password: PASSWORD, refused: MEMBER_REFUSED });
    expect(new URL(page.url()).pathname === "/portal", `a limited sign-in moved to ${page.url()}`);
    expect(sessionsOf(evidence, ADA.email).length === 0, "the right password started a session while limited");
    const stored = failures(evidence);
    expect(stored.every((failure) => failure.email === ADA.email && failure.client === GUESSER), `failures were not stored for Ada from the guessing client: ${JSON.stringify(stored)}`);
    expect(stored.every((failure) => !JSON.stringify(failure).includes("wrong-guess")), "a guessed password was stored");
    await evidence.step("member-limited-after-5-wrong-passwords");

    await guessUntilLimited({ page, evidence, form: memberForm, email: "nobody@example.com", password: PASSWORD, refused: MEMBER_REFUSED });
    await evidence.step("unknown-email-limited-with-the-same-message");

    await fromClient(page, ADA_AT_HOME);
    await signIn(page, baseUrl, { email: ADA.email });
    await page.getByText(`Signed in as ${ADA.name}`).waitFor();
    await evidence.step("member-signs-in-from-another-client-meanwhile");
    await signOutIfSignedIn(page, baseUrl);

    const created = createFirstStaff(databaseUrl);
    expect(created.status === 0 && created.setupPath !== undefined, `create-first-staff failed (exit ${created.status}): ${created.stderr}${created.stdout}`);
    await setPasswordWithLink(page, baseUrl, created.setupPath, STAFF.password);
    await fromClient(page, STAFF_GUESSER);
    await page.goto(`${baseUrl}/sign-in`);
    const staffForm = page.getByRole("form", { name: "Staff sign in" });
    await guessUntilLimited({ page, evidence, form: staffForm, email: STAFF.email, password: STAFF.password, refused: STAFF_REFUSED });
    expect(new URL(page.url()).pathname === "/sign-in", `a limited staff sign-in moved to ${page.url()}`);
    expect(sessionsOf(evidence, STAFF.email).length === 0, "the right staff password started a session while limited");
    await evidence.step("staff-limited-after-5-wrong-passwords");

    await ageEveryFailure(databaseUrl, 15);
    evidence.note("time passes", "every stored sign-in failure moved 15 minutes into the past, as if the window had gone by");

    await fromClient(page, GUESSER);
    await signIn(page, baseUrl, { email: ADA.email });
    await page.getByText(`Signed in as ${ADA.name}`).waitFor();
    await evidence.step("member-right-password-works-after-the-window");
    await signOutIfSignedIn(page, baseUrl);

    await fromClient(page, STAFF_GUESSER);
    await signInAsStaffWith(page, baseUrl, STAFF);
    await page.getByRole("form", { name: "Staff account" }).getByText(`Signed in as ${STAFF.name}`).waitFor();
    expect(failures(evidence).length === 0, `failures older than the window were kept: ${JSON.stringify(failures(evidence))}`);
    await evidence.step("staff-right-password-works-after-the-window");
  },
};
