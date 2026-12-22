function expect(condition, message) {
  if (!condition) throw new Error(message);
}

function isoDateInDays(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${String(date.getFullYear())}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function formatDate(isoDate) {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${isoDate}T00:00:00.000Z`));
}

export default {
  description: "Add a member through the form: with a future membership, with no membership, validation errors, duplicate email.",
  covers: ["src/features/members/", "src/app/(staff-portal)/members/"],
  async run({ page, baseUrl, evidence }) {
    await page.goto(`${baseUrl}/members`);
    const form = page.getByRole("form", { name: "Add member" });
    const before = evidence.readData("members").length;

    await form.getByLabel("Name").fill("Ada Lovelace");
    await form.getByLabel("Email").fill("ADA@Example.com");
    const startsOn = isoDateInDays(30);
    await form.getByLabel("Membership").selectOption("annual");
    await form.getByLabel("Start date").fill(startsOn);
    await evidence.step("filled-valid");
    await form.getByRole("button", { name: "Add member" }).click();
    await form.getByRole("status").filter({ hasText: "Added Ada Lovelace." }).waitFor();
    const row = page.getByTestId("member-row").filter({ hasText: "ada@example.com" });
    await row.waitFor();
    expect((await row.locator("td:nth-child(3)").textContent()) === "Annual", "row does not show the Annual plan");
    const shownStart = await row.getByTestId("member-start-date").textContent();
    expect(shownStart === formatDate(startsOn), `row shows start date ${JSON.stringify(shownStart)}, expected ${formatDate(startsOn)}`);
    const shownStatus = await row.getByTestId("member-status").textContent();
    expect(shownStatus === `Starts ${formatDate(startsOn)}`, `a membership starting in 30 days shows status ${JSON.stringify(shownStatus)}`);
    expect((await form.getByLabel("Name").inputValue()) === "", "form did not reset after adding");
    const stored = evidence.readData("members");
    expect(stored.length === before + 1, `expected ${before + 1} stored members, found ${stored.length}`);
    expect(
      stored.some((m) => m.email === "ada@example.com" && m.membership?.plan === "annual" && m.membership?.startsOn === startsOn),
      "stored member missing, not normalised, or without its membership start date",
    );
    evidence.note("stored members", stored.length);
    await evidence.step("added");

    await form.getByLabel("Name").fill("Grace Hopper");
    await form.getByLabel("Email").fill("grace@example.com");
    await form.getByLabel("Membership").selectOption("none");
    await form.getByRole("button", { name: "Add member" }).click();
    await form.getByRole("status").filter({ hasText: "Added Grace Hopper." }).waitFor();
    const graceRow = page.getByTestId("member-row").filter({ hasText: "grace@example.com" });
    await graceRow.waitFor();
    const graceMembership = await graceRow.getByTestId("member-membership").textContent();
    expect(graceMembership === "No membership", `member without a membership shows ${JSON.stringify(graceMembership)}`);
    const grace = evidence.readData("members").find((m) => m.email === "grace@example.com");
    expect(grace !== undefined && grace.membership === null, `stored member without a membership: ${JSON.stringify(grace)}`);
    await evidence.step("added-without-membership");

    await form.getByLabel("Name").fill("Alan Turing");
    await form.getByLabel("Email").fill("alan@example.com");
    await form.getByLabel("Membership").selectOption("monthly");
    await form.getByLabel("Start date").fill("");
    await form.getByRole("button", { name: "Add member" }).click();
    await form.getByRole("alert").filter({ hasText: "Enter the membership start date" }).waitFor();
    expect(evidence.readData("members").length === before + 2, "a membership without a start date changed stored members");
    await evidence.step("start-date-required");

    await form.getByLabel("Name").fill("");
    await form.getByLabel("Email").fill("not-an-email");
    await form.getByRole("button", { name: "Add member" }).click();
    await form.getByRole("alert").filter({ hasText: "Enter a valid email address" }).waitFor();
    await form.getByRole("alert").filter({ hasText: "Enter the member's name" }).waitFor();
    expect(evidence.readData("members").length === before + 2, "an invalid submission changed stored members");
    await evidence.step("validation-errors");

    await form.getByLabel("Name").fill("A".repeat(121));
    await form.getByLabel("Email").fill("long@example.com");
    await form.getByRole("button", { name: "Add member" }).click();
    await form.getByRole("alert").filter({ hasText: "Keep the name to 120 characters or fewer" }).waitFor({ timeout: 10_000 }).catch(async () => {
      const shown = await form.getByRole("alert").allTextContents();
      throw new Error(`expected a readable error for a 121-character name, got ${JSON.stringify(shown)}`);
    });
    expect(evidence.readData("members").length === before + 2, "an over-long name changed stored members");
    await evidence.step("name-too-long");

    await form.getByLabel("Name").fill("Ada Again");
    await form.getByLabel("Email").fill("ada@example.com");
    await form.getByRole("button", { name: "Add member" }).click();
    await form.getByRole("alert").filter({ hasText: "ada@example.com is already a member." }).waitFor();
    expect(evidence.readData("members").length === before + 2, "a duplicate submission changed stored members");
    expect((await page.getByTestId("member-row").filter({ hasText: "ada@example.com" }).count()) === 1, "duplicate row rendered");
    await evidence.step("duplicate-rejected");
  },
};
