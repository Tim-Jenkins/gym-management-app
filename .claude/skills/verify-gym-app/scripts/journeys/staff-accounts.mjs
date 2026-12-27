import { createHash } from "node:crypto";
import { PASSWORD, signUp } from "./lib/members.mjs";
import { createFirstStaff, setPasswordWithLink, signInAsStaff, signInAsStaffWith, STAFF } from "./lib/staff.mjs";

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

const COLLEAGUE = { name: "Cy Coach", email: "cy@studio.example", password: "cy-staff-password" };

async function expectStaffSignIn(page, baseUrl, why) {
  await page.waitForURL(`${baseUrl}/sign-in`).catch(() => {
    throw new Error(`${why}: expected staff sign-in at /sign-in, got ${page.url()}`);
  });
  await page.getByRole("heading", { level: 1, name: "Staff sign in" }).waitFor();
}

async function refusedSignIn(page, baseUrl, email, password) {
  await page.goto(`${baseUrl}/sign-in`);
  const form = page.getByRole("form", { name: "Staff sign in" });
  await form.getByLabel("Email").fill(email);
  await form.getByLabel("Password").fill(password);
  await form.getByRole("button", { name: "Sign in" }).click();
  await form.getByRole("alert").filter({ hasText: "That email and password don't match a staff account." }).waitFor();
  expect(new URL(page.url()).pathname === "/sign-in", `a refused staff sign-in for ${email} left /sign-in for ${page.url()}`);
  expect((await form.getByLabel("Email").inputValue()) === email, "a refused staff sign-in cleared the email");
}

// The form resets to the last entered values when an action returns, so fill only once that has settled.
async function submitStaff(form, { name, email }) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    await form.getByLabel("Name").fill(name);
    await form.getByLabel("Email").fill(email);
    await form.page().waitForTimeout(100);
    if ((await form.getByLabel("Name").inputValue()) === name && (await form.getByLabel("Email").inputValue()) === email) break;
  }
  await form.getByRole("button", { name: "Add staff account" }).click();
}

function staffRow(page, name) {
  return page.getByRole("table", { name: "Staff accounts" }).getByRole("row").filter({ hasText: name });
}

export default {
  description:
    "Staff accounts: the first-staff command makes the first account and refuses once one exists; staff add a colleague and get a single-use setup link; the colleague sets a password with it and signs in; the link can't be used again; wrong passwords and member accounts are refused at staff sign-in; staff remove a colleague, who is signed out at once and can't sign in; nobody can remove their own account.",
  covers: ["src/features/staff/", "src/app/(staff-portal)/", "src/lib/server/auth.ts", "src/lib/server/schema.ts"],
  async run({ page, baseUrl, databaseUrl, evidence }) {
    await signInAsStaff({ page, baseUrl, databaseUrl });
    const accountsAfterFirst = evidence.readData("accounts");
    expect(accountsAfterFirst.length === 1 && accountsAfterFirst[0].kind === "staff" && accountsAfterFirst[0].email === STAFF.email, `first-staff command stored ${JSON.stringify(accountsAfterFirst)}`);
    await evidence.step("first-staff-signed-in");

    const again = createFirstStaff(databaseUrl, { name: "Second First", email: "second@studio.example" });
    expect(again.status === 1 && again.stderr.includes("a staff account already exists"), `create-first-staff ran again with exit ${again.status}: ${again.stderr}${again.stdout}`);
    expect(evidence.readData("accounts").length === 1, "create-first-staff stored an account even though staff existed");
    evidence.note("create-first-staff with staff already present", again.stderr.trim());

    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Staff" }).click();
    await page.waitForURL(`${baseUrl}/staff`);
    expect((await staffRow(page, STAFF.name).getByRole("cell").allTextContents()).includes("You"), "the signed-in staff member's row doesn't say You");
    expect((await staffRow(page, STAFF.name).getByRole("button", { name: "Remove" }).count()) === 0, "staff can remove their own account");
    expect((await staffRow(page, STAFF.name).textContent()).includes("Password set"), "the first staff account doesn't show Password set");

    const add = page.getByRole("form", { name: "Add staff account" });
    await add.getByRole("button", { name: "Add staff account" }).click();
    await add.getByRole("alert").filter({ hasText: "Enter their name" }).waitFor();
    await submitStaff(add, { name: "Cy Coach", email: "not-an-email" });
    await add.getByRole("alert").filter({ hasText: "Enter a valid email address" }).waitFor();
    expect((await add.getByLabel("Name").inputValue()) === "Cy Coach", "the name was cleared after an invalid email");
    await submitStaff(add, { name: "Cy Coach", email: ` ${STAFF.email.toUpperCase()} ` });
    await add.getByRole("alert").filter({ hasText: `${STAFF.email} already has an account.` }).waitFor();
    expect(evidence.readData("accounts").length === 1, "an invalid or duplicate staff account was stored");
    await evidence.step("add-staff-refusals");

    const member = await signUp(page, baseUrl, evidence, { name: "Mo Member", email: "mo@example.com" });
    await page.goto(`${baseUrl}/staff`);
    await submitStaff(add, { name: "Mo As Staff", email: member.email });
    await add.getByRole("alert").filter({ hasText: `${member.email} already has an account.` }).waitFor();

    await submitStaff(add, { name: COLLEAGUE.name, email: COLLEAGUE.email.toUpperCase() });
    const added = add.getByRole("status");
    await added.filter({ hasText: `Added ${COLLEAGUE.name}.` }).waitFor();
    const setupLink = await added.getByLabel("Setup link").inputValue();
    const setupPath = new URL(setupLink).pathname;
    expect(/^\/setup\/[\w-]{40,}$/.test(setupPath) && setupLink.startsWith(baseUrl), `setup link looks wrong: ${setupLink}`);
    expect((await added.textContent()).includes("works once and expires"), "the setup link doesn't say it works once and expires");
    await staffRow(page, COLLEAGUE.name).filter({ hasText: "Setup link waiting, expires" }).waitFor();
    await evidence.step("colleague-added-with-setup-link");

    const colleagueAccount = evidence.readData("accounts").find((account) => account.email === COLLEAGUE.email);
    expect(colleagueAccount?.kind === "staff", `colleague account: ${JSON.stringify(colleagueAccount)}`);
    expect(!evidence.readData("account_credentials").some((credential) => credential.ownerId === colleagueAccount.id), "the colleague has a password before using the setup link");
    const token = setupPath.split("/").at(-1);
    const links = evidence.readData("staff_setup_links");
    expect(links.length === 1 && links[0].tokenHash === createHash("sha256").update(token).digest("hex"), `setup links stored: ${JSON.stringify(links)}`);
    expect(!JSON.stringify(links).includes(token), "the setup link's token is stored in plain text");
    const expiresInDays = (Date.parse(links[0].expiresAt) - Date.now()) / (24 * 60 * 60 * 1000);
    expect(expiresInDays > 6.9 && expiresInDays <= 7, `the setup link expires in ${expiresInDays} days, not 7`);

    const colleagueContext = await page.context().browser().newContext({ viewport: { width: 1280, height: 800 } });
    const colleague = await colleagueContext.newPage();
    try {
      await colleague.goto(setupLink);
      await colleague.getByText(`Welcome, ${COLLEAGUE.name}. Choose a password for ${COLLEAGUE.email}.`).waitFor();
      const setForm = colleague.getByRole("form", { name: "Set your password" });
      await setForm.getByLabel("New password").fill("short");
      await setForm.getByRole("button", { name: "Set password" }).click();
      await setForm.getByRole("alert").filter({ hasText: "Use at least 8 characters for your password" }).waitFor();
      expect(evidence.readData("staff_setup_links").length === 1, "a refused password used up the setup link");
      await evidence.step("setup-short-password-refused");
      await setPasswordWithLink(colleague, baseUrl, setupPath, COLLEAGUE.password);
      expect(evidence.readData("staff_setup_links").length === 0, "the setup link is still stored after it was used");
      const credentials = evidence.readData("account_credentials").filter((credential) => credential.ownerId === colleagueAccount.id);
      expect(credentials.length === 1 && credentials[0].password !== COLLEAGUE.password, `colleague credentials: ${credentials.length}`);

      await signInAsStaffWith(colleague, baseUrl, COLLEAGUE);
      await colleague.getByRole("form", { name: "Staff account" }).getByText(`Signed in as ${COLLEAGUE.name}`).waitFor();
      await colleague.goto(`${baseUrl}/members`);
      await colleague.getByRole("heading", { level: 1, name: "Members" }).waitFor();
      await evidence.step("colleague-signed-in");

      const stranger = await colleague.context().browser().newContext();
      try {
        const strangerPage = await stranger.newPage();
        await strangerPage.goto(setupLink);
        await strangerPage.getByRole("alert").filter({ hasText: "This setup link has expired or has already been used." }).waitFor();
        expect((await strangerPage.getByRole("form", { name: "Set your password" }).count()) === 0, "a used setup link still offers the password form");
        await refusedSignIn(strangerPage, baseUrl, COLLEAGUE.email, "wrong-password");
        await refusedSignIn(strangerPage, baseUrl, member.email, PASSWORD);
        expect(!(await stranger.cookies()).some((cookie) => cookie.name === "gym-staff.session_token"), "a refused staff sign-in set a staff session cookie");
        expect(!evidence.readData("account_sessions").some((session) => session.accountId === member.accountId), "a member's staff sign-in attempt left a session behind");
        evidence.note("refused at staff sign-in", ["the colleague with a wrong password", "a member with their own password"]);
      } finally {
        await stranger.close();
      }

      await page.goto(setupLink);
      await page.getByRole("alert").filter({ hasText: "This setup link has expired or has already been used." }).waitFor();
      await evidence.step("used-setup-link-refused");

      await page.goto(`${baseUrl}/staff`);
      await staffRow(page, COLLEAGUE.name).filter({ hasText: "Password set" }).waitFor();
      await staffRow(page, COLLEAGUE.name).getByRole("button", { name: "Remove" }).click();
      await staffRow(page, COLLEAGUE.name).waitFor({ state: "detached" });
      expect(!evidence.readData("accounts").some((account) => account.email === COLLEAGUE.email), "the removed colleague's account is still stored");
      expect(!evidence.readData("account_sessions").some((session) => session.accountId === colleagueAccount.id), "the removed colleague still has a session");
      await evidence.step("colleague-removed");

      await colleague.goto(`${baseUrl}/members`);
      await expectStaffSignIn(colleague, baseUrl, "the removed colleague visiting /members");
      await refusedSignIn(colleague, baseUrl, COLLEAGUE.email, COLLEAGUE.password);
      await evidence.step("removed-colleague-signed-out");
    } finally {
      await colleagueContext.close();
    }

    await page.goto(`${baseUrl}/staff`);
    await page.getByRole("form", { name: "Staff account" }).getByRole("button", { name: "Sign out" }).click();
    await expectStaffSignIn(page, baseUrl, "signing out of the staff portal");
    expect(!(await page.context().cookies()).some((cookie) => cookie.name === "gym-staff.session_token"), "signing out left the staff session cookie behind");
    await page.goto(`${baseUrl}/staff`);
    await expectStaffSignIn(page, baseUrl, "visiting /staff after signing out");
    await evidence.step("signed-out");
  },
};
