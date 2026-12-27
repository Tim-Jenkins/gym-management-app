import { daysFromNow, wallClock } from "./lib/studio-clock.mjs";
import { PASSWORD, signIn, signUp } from "./lib/members.mjs";
import { signInAsStaff } from "./lib/staff.mjs";

const MEMBER_SESSION_COOKIE = "better-auth.session_token";

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

const PHONE = { width: 390, height: 844 };

async function expectAlert(scope, text) {
  await scope.getByRole("alert").filter({ hasText: text }).waitFor({ timeout: 10_000 }).catch(async () => {
    const shown = await scope.getByRole("alert").allTextContents();
    throw new Error(`expected alert ${JSON.stringify(text)}, got ${JSON.stringify(shown)}`);
  });
}

async function scheduleSpin(page, baseUrl, evidence) {
  await page.goto(`${baseUrl}/class-types`);
  const classType = page.getByRole("form", { name: "Add class type" });
  await classType.getByLabel("Name").fill("Spin");
  await classType.getByLabel("Default duration (minutes)").fill("45");
  await classType.getByLabel("Default capacity").fill("20");
  await classType.getByRole("button", { name: "Add class type" }).click();
  await classType.getByRole("status").filter({ hasText: "Added Spin." }).waitFor();
  await page.goto(`${baseUrl}/sessions`);
  const form = page.getByRole("form", { name: "Schedule session" });
  await form.getByLabel("Class type").selectOption({ label: "Spin" });
  await form.getByLabel("Starts at").fill(wallClock(daysFromNow(2, 18, 0)));
  await form.getByLabel("Coach").fill("Kim");
  await form.getByLabel("Capacity").fill("10");
  await form.getByRole("button", { name: "Schedule session" }).click();
  await form.getByRole("status").filter({ hasText: "Scheduled Spin" }).waitFor();
  return evidence.readData("sessions")[0];
}

function memberAccounts(evidence) {
  return evidence.readData("accounts").filter((account) => account.kind === "member");
}

function staffAccountId(evidence) {
  return evidence.readData("accounts").find((account) => account.kind === "staff")?.id;
}

function counts(evidence) {
  return { members: evidence.readData("members").length, accounts: memberAccounts(evidence).length };
}

function expectNothingStored(evidence, before, why) {
  const now = counts(evidence);
  expect(JSON.stringify(now) === JSON.stringify(before), `${why} changed what is stored: ${JSON.stringify(before)} -> ${JSON.stringify(now)}`);
}

export default {
  description:
    "A new person signs up in the member portal (account and member stored together, email normalised, password hashed), lands on the portal home, buys credits, books a session, signs out and signs back in to see it; a wrong password is refused; validation, short passwords and duplicate emails (any case) are refused with nothing stored; staff see the new member but no longer have an Add member form.",
  covers: ["src/features/member-portal/", "src/app/(member-portal)/", "src/features/members/", "src/app/(staff-portal)/(signed-in)/members/", "src/lib/server/auth.ts", "src/lib/account-password.ts"],
  async run({ page, baseUrl, databaseUrl, evidence }) {
    await signInAsStaff({ page, baseUrl, databaseUrl });
    const session = await scheduleSpin(page, baseUrl, evidence);
    await page.goto(`${baseUrl}/members`);
    expect((await page.getByRole("form", { name: "Add member" }).count()) === 0, "the staff portal still offers an Add member form");
    await page.getByText("New members join by signing up in the member portal.").waitFor();
    await evidence.step("staff-cannot-add-members");

    await page.setViewportSize(PHONE);
    await page.goto(`${baseUrl}/portal`);
    await page.getByRole("heading", { level: 1, name: "Sign in" }).waitFor();
    await page.getByRole("link", { name: "Sign up" }).click();
    await page.waitForURL(`${baseUrl}/portal/sign-up`);
    const form = page.getByRole("form", { name: "Sign up" });
    const before = counts(evidence);
    expect(before.members === 0 && before.accounts === 0, `run should start this journey with an empty gym, found ${JSON.stringify(before)}`);

    await form.getByRole("button", { name: "Sign up" }).click();
    await expectAlert(form, "Enter your name");
    await expectAlert(form, "Enter a valid email address");
    await expectAlert(form, "Use at least 8 characters for your password");
    expectNothingStored(evidence, before, "an empty sign-up");
    await evidence.step("empty-form-refused");

    await form.getByLabel("Name").fill("A".repeat(121));
    await form.getByLabel("Email").fill("not-an-email");
    await form.getByLabel("Password").fill("short");
    await form.getByRole("button", { name: "Sign up" }).click();
    await expectAlert(form, "Keep the name to 120 characters or fewer");
    await expectAlert(form, "Enter a valid email address");
    await expectAlert(form, "Use at least 8 characters for your password");
    expectNothingStored(evidence, before, "an invalid sign-up");
    expect((await form.getByLabel("Name").inputValue()) === "A".repeat(121), "the form lost the name after a refused sign-up");
    expect((await form.getByLabel("Email").inputValue()) === "not-an-email", "the form lost the email after a refused sign-up");
    expect((await form.getByLabel("Password").inputValue()) === "", "the form kept the password after a refused sign-up");
    await evidence.step("validation-errors");

    await form.getByLabel("Name").fill("  Ada Lovelace ");
    await form.getByLabel("Email").fill("ADA@Example.com");
    await form.getByLabel("Password").fill(PASSWORD);
    await evidence.step("filled-valid");
    await form.getByRole("button", { name: "Sign up" }).click();
    await page.waitForURL(`${baseUrl}/portal/home`);
    await page.getByText("Signed in as Ada Lovelace").waitFor();
    await evidence.step("landed-on-portal-home");

    const [account] = memberAccounts(evidence);
    const [member] = evidence.readData("members");
    const credentials = evidence.readData("account-credentials").filter((credential) => credential.ownerId !== staffAccountId(evidence));
    expect(memberAccounts(evidence).length === 1 && account.email === "ada@example.com" && account.name === "Ada Lovelace", `stored member accounts: ${JSON.stringify(memberAccounts(evidence))}`);
    expect(
      evidence.readData("members").length === 1 && member.email === "ada@example.com" && member.name === "Ada Lovelace" && member.accountId === account.id && member.membership === null,
      `the member was not stored with the account: ${JSON.stringify(evidence.readData("members"))}`,
    );
    expect(credentials.length === 1 && credentials[0].ownerId === account.id, `stored credentials: ${credentials.length}`);
    expect(typeof credentials[0].password === "string" && !credentials[0].password.includes(PASSWORD), "the password was stored as typed instead of hashed");
    const cookies = await page.context().cookies();
    const sessionCookie = cookies.find((cookie) => cookie.name === MEMBER_SESSION_COOKIE);
    expect(sessionCookie !== undefined && sessionCookie.httpOnly && sessionCookie.sameSite === "Lax", `session cookie: ${JSON.stringify(sessionCookie)}`);
    expect(!cookies.some((cookie) => cookie.value.includes(member.id)), "a cookie holds the member's id");

    await page.getByRole("navigation", { name: "Portal" }).getByRole("link", { name: "Membership" }).click();
    const buy = page.getByRole("form", { name: "Buy class pack" });
    await buy.getByLabel("Credits").fill("5");
    await buy.getByRole("button", { name: "Buy class pack" }).click();
    await buy.getByRole("status").filter({ hasText: "You bought a pack of 5 credits." }).waitFor();
    await page.getByRole("navigation", { name: "Portal" }).getByRole("link", { name: "Schedule" }).click();
    const card = page.getByTestId("schedule-session").filter({ hasText: "Coach: Kim" });
    await card.getByRole("button", { name: "Book" }).click();
    await card.getByRole("status").filter({ hasText: "You're booked in, using 1 credit." }).waitFor();
    const bookings = evidence.readData("bookings");
    expect(bookings.length === 1 && bookings[0].memberId === member.id && bookings[0].sessionId === session.id && bookings[0].status === "booked", `stored bookings: ${JSON.stringify(bookings)}`);
    await evidence.step("booked-a-session");

    await page.getByRole("navigation", { name: "Portal" }).getByRole("button", { name: "Sign out" }).click();
    await page.waitForURL(`${baseUrl}/portal`);
    expect(!(await page.context().cookies()).some((cookie) => cookie.name === MEMBER_SESSION_COOKIE), "signing out left the session cookie behind");
    expect(evidence.readData("account-sessions").filter((session) => session.accountId === account.id).length === 0, "signing out left the session stored");
    await page.goto(`${baseUrl}/portal/schedule`);
    await page.waitForURL(`${baseUrl}/portal`);
    await evidence.step("signed-out");

    const signInForm = page.getByRole("form", { name: "Sign in" });
    await signInForm.getByLabel("Email").fill("ada@example.com");
    await signInForm.getByLabel("Password").fill(`${PASSWORD}-wrong`);
    await signInForm.getByRole("button", { name: "Sign in" }).click();
    await expectAlert(signInForm, "That email and password don't match an account.");
    expect(new URL(page.url()).pathname === "/portal", `a wrong password moved to ${page.url()}`);
    expect(evidence.readData("account-sessions").filter((session) => session.accountId === account.id).length === 0, "a wrong password started a session");
    expect((await signInForm.getByLabel("Email").inputValue()) === "ada@example.com", "the sign-in form lost the email after a wrong password");
    await signInForm.getByLabel("Email").fill("nobody@example.com");
    await signInForm.getByLabel("Password").fill(PASSWORD);
    await signInForm.getByRole("button", { name: "Sign in" }).click();
    await expectAlert(signInForm, "That email and password don't match an account.");
    await evidence.step("wrong-password-refused");

    await signIn(page, baseUrl, { email: "ADA@example.com" });
    await page.getByText("Signed in as Ada Lovelace").waitFor();
    await page.getByRole("navigation", { name: "Portal" }).getByRole("link", { name: "My bookings" }).click();
    await page.getByTestId("my-booking").filter({ hasText: "Coach: Kim" }).waitFor();
    await evidence.step("signed-back-in-sees-booking");

    await page.goto(`${baseUrl}/portal/sign-up`);
    await page.waitForURL(`${baseUrl}/portal/home`);
    await page.getByRole("navigation", { name: "Portal" }).getByRole("button", { name: "Sign out" }).click();
    await page.waitForURL(`${baseUrl}/portal`);

    const signedUp = counts(evidence);
    await page.goto(`${baseUrl}/portal/sign-up`);
    await form.getByLabel("Name").fill("Ada Again");
    await form.getByLabel("Email").fill("Ada@EXAMPLE.com");
    await form.getByLabel("Password").fill("another-password");
    await form.getByRole("button", { name: "Sign up" }).click();
    await expectAlert(form, "ada@example.com already has an account. Sign in instead.");
    expectNothingStored(evidence, signedUp, "a duplicate sign-up");
    await evidence.step("duplicate-email-refused");

    const grace = await signUp(page, baseUrl, evidence, { name: "Grace Hopper", email: "grace@example.com" });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${baseUrl}/members`);
    const graceRow = page.getByTestId("member-row").filter({ hasText: "grace@example.com" });
    await graceRow.getByTestId("member-membership").filter({ hasText: "No membership" }).waitFor();
    expect(grace.membership === null && grace.accountId !== null, `Grace was stored as ${JSON.stringify(grace)}`);
    expect((await page.getByTestId("member-row").count()) === 2, "staff list does not show both members who signed up");
    await evidence.step("staff-see-members-who-signed-up");
  },
};
