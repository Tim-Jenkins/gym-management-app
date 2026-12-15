function expect(condition, message) {
  if (!condition) throw new Error(message);
}

export default {
  description: "Add a member through the form: success, validation errors, duplicate email.",
  covers: ["src/features/members/", "src/app/members/"],
  async run({ page, baseUrl, evidence }) {
    await page.goto(`${baseUrl}/members`);
    const form = page.getByRole("form", { name: "Add member" });
    const before = evidence.readData("members").length;

    await form.getByLabel("Name").fill("Ada Lovelace");
    await form.getByLabel("Email").fill("ADA@Example.com");
    await form.getByLabel("Plan").selectOption("annual");
    await evidence.step("filled-valid");
    await form.getByRole("button", { name: "Add member" }).click();
    await form.getByRole("status").filter({ hasText: "Added Ada Lovelace." }).waitFor();
    const row = page.getByTestId("member-row").filter({ hasText: "ada@example.com" });
    await row.waitFor();
    expect((await row.locator("td:nth-child(3)").textContent()) === "Annual", "row does not show the Annual plan");
    expect((await form.getByLabel("Name").inputValue()) === "", "form did not reset after adding");
    const stored = evidence.readData("members");
    expect(stored.length === before + 1, `expected ${before + 1} stored members, found ${stored.length}`);
    expect(stored.some((m) => m.email === "ada@example.com" && m.plan === "annual"), "stored member missing or not normalised");
    evidence.note("stored members", stored.length);
    await evidence.step("added");

    await form.getByLabel("Name").fill("");
    await form.getByLabel("Email").fill("not-an-email");
    await form.getByRole("button", { name: "Add member" }).click();
    await form.getByRole("alert").filter({ hasText: "Enter a valid email address" }).waitFor();
    await form.getByRole("alert").filter({ hasText: "Enter the member's name" }).waitFor();
    expect(evidence.readData("members").length === before + 1, "an invalid submission changed stored members");
    await evidence.step("validation-errors");

    await form.getByLabel("Name").fill("A".repeat(121));
    await form.getByLabel("Email").fill("long@example.com");
    await form.getByRole("button", { name: "Add member" }).click();
    await form.getByRole("alert").filter({ hasText: "Keep the name to 120 characters or fewer" }).waitFor({ timeout: 10_000 }).catch(async () => {
      const shown = await form.getByRole("alert").allTextContents();
      throw new Error(`expected a readable error for a 121-character name, got ${JSON.stringify(shown)}`);
    });
    expect(evidence.readData("members").length === before + 1, "an over-long name changed stored members");
    await evidence.step("name-too-long");

    await form.getByLabel("Name").fill("Ada Again");
    await form.getByLabel("Email").fill("ada@example.com");
    await form.getByRole("button", { name: "Add member" }).click();
    await form.getByRole("alert").filter({ hasText: "ada@example.com is already a member." }).waitFor();
    expect(evidence.readData("members").length === before + 1, "a duplicate submission changed stored members");
    expect((await page.getByTestId("member-row").filter({ hasText: "ada@example.com" }).count()) === 1, "duplicate row rendered");
    await evidence.step("duplicate-rejected");
  },
};
