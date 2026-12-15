function expect(condition, message) {
  if (!condition) throw new Error(message);
}

async function addMember(page, { name, email, plan }) {
  const form = page.getByRole("form", { name: "Add member" });
  await form.getByLabel("Name").fill(name);
  await form.getByLabel("Email").fill(email);
  await form.getByLabel("Plan").selectOption(plan);
  await form.getByRole("button", { name: "Add member" }).click();
  await form.getByRole("status").filter({ hasText: `Added ${name}.` }).waitFor();
}

export default {
  description: "Empty state on a fresh gym; new members list newest first and survive a reload.",
  async run({ page, baseUrl, evidence }) {
    await page.goto(`${baseUrl}/members`);
    const existing = evidence.readData("members").length;
    if (existing === 0) {
      await page.getByTestId("members-empty").waitFor();
      await evidence.step("empty-state");
    } else {
      evidence.note("empty state not checked: other journeys already added members", existing);
    }

    await addMember(page, { name: "First Member", email: "first@example.com", plan: "monthly" });
    await addMember(page, { name: "Second Member", email: "second@example.com", plan: "annual" });
    await page.reload();

    const rows = page.getByTestId("member-row");
    await rows.nth(1).waitFor();
    const names = (await rows.locator("td:first-child").allTextContents()).slice(0, 2);
    expect(JSON.stringify(names) === JSON.stringify(["Second Member", "First Member"]), `expected newest first, got ${JSON.stringify(names)}`);
    const plans = (await rows.locator("td:nth-child(3)").allTextContents()).slice(0, 2);
    expect(JSON.stringify(plans) === JSON.stringify(["Annual", "Monthly"]), `plan labels wrong: ${JSON.stringify(plans)}`);
    expect((await page.getByTestId("members-empty").count()) === 0, "empty state still visible with members");
    evidence.note("rows after reload", names);
    await evidence.step("two-members-after-reload");
  },
};
