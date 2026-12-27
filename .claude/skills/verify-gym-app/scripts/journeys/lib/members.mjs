// Members come to exist only by signing up in the member portal, so journeys create them that way.
export const PASSWORD = "journey-password-1";

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

export async function signOutIfSignedIn(page, baseUrl) {
  await page.goto(`${baseUrl}/portal/home`);
  const signOut = page.getByRole("navigation", { name: "Portal" }).getByRole("button", { name: "Sign out" });
  if ((await signOut.count()) === 0) return;
  await signOut.click();
  await page.waitForURL(`${baseUrl}/portal`);
}

// Signs a new member up through the portal form and returns the stored member. Leaves them signed in when keepSignedIn is set.
export async function signUp(page, baseUrl, evidence, { name, email, password = PASSWORD, keepSignedIn = false }) {
  await signOutIfSignedIn(page, baseUrl);
  await page.goto(`${baseUrl}/portal/sign-up`);
  const form = page.getByRole("form", { name: "Sign up" });
  await form.getByLabel("Name").fill(name);
  await form.getByLabel("Email").fill(email);
  await form.getByLabel("Password").fill(password);
  await form.getByRole("button", { name: "Sign up" }).click();
  await page.waitForURL(`${baseUrl}/portal/home`).catch(async () => {
    const alerts = await page.getByRole("alert").allTextContents();
    throw new Error(`signing up ${name} did not land on /portal/home (at ${page.url()}, alerts ${JSON.stringify(alerts)})`);
  });
  await page.getByText(`Signed in as ${name}`).waitFor();
  const member = evidence.readData("members").find((m) => m.email === email.trim().toLowerCase());
  expect(member !== undefined, `${name} signed up but no member was stored`);
  if (!keepSignedIn) await signOutIfSignedIn(page, baseUrl);
  return member;
}

export async function signIn(page, baseUrl, { email, password = PASSWORD }) {
  await page.goto(`${baseUrl}/portal`);
  const form = page.getByRole("form", { name: "Sign in" });
  await form.getByLabel("Email").fill(email);
  await form.getByLabel("Password").fill(password);
  await form.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(`${baseUrl}/portal/home`).catch(async () => {
    const alerts = await page.getByRole("alert").allTextContents();
    throw new Error(`signing in as ${email} did not land on /portal/home (at ${page.url()}, alerts ${JSON.stringify(alerts)})`);
  });
}

// Staff give an existing member a membership from their page in the staff portal.
export async function startMembershipAsStaff(page, baseUrl, member, { plan = "monthly", startsOn } = {}) {
  await page.goto(`${baseUrl}/members/${member.id}`);
  const form = page.getByRole("form", { name: "Start membership" });
  await form.getByLabel("Plan").selectOption(plan);
  if (startsOn !== undefined) await form.getByLabel("Start date").fill(startsOn);
  await form.getByRole("button", { name: "Start membership" }).click();
  await page.getByRole("button", { name: /^Switch to / }).waitFor({ timeout: 10_000 }).catch(async () => {
    const alerts = await form.getByRole("alert").allTextContents();
    throw new Error(`staff could not start ${member.name}'s membership: ${JSON.stringify(alerts)}`);
  });
}

export async function sellPackAsStaff(page, baseUrl, member, credits) {
  await page.goto(`${baseUrl}/members/${member.id}`);
  const sell = page.getByRole("form", { name: "Sell class pack" });
  await sell.getByLabel("Credits").fill(String(credits));
  await sell.getByRole("button", { name: "Sell class pack" }).click();
  await sell.getByRole("status").filter({ hasText: "Sold a pack of" }).waitFor();
}

// Signs in as the member with this name, looking up their email in the stored members.
export async function signInAs(page, baseUrl, evidence, name, password = PASSWORD) {
  const member = evidence.readData("members").find((m) => m.name === name);
  expect(member !== undefined, `no member named ${name} to sign in as`);
  await signOutIfSignedIn(page, baseUrl);
  await signIn(page, baseUrl, { email: member.email, password });
  await page.getByText(`Signed in as ${name}`).waitFor();
}

// A member who signed up in the portal, then (optionally) got a monthly membership and a class pack from staff.
export async function addMember(page, baseUrl, evidence, { name, email, membershipStartsOn, plan = "monthly", credits }) {
  const member = await signUp(page, baseUrl, evidence, { name, email });
  if (membershipStartsOn !== undefined) await startMembershipAsStaff(page, baseUrl, member, { plan, startsOn: membershipStartsOn });
  if (credits !== undefined) await sellPackAsStaff(page, baseUrl, member, credits);
  return evidence.readData("members").find((m) => m.id === member.id);
}
