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
  description: "Empty state and no count on a fresh gym; new members list newest first, counted, and survive a reload.",
  covers: ["src/features/members/", "src/app/members/"],
  async run({ page, baseUrl, evidence }) {
    await page.goto(`${baseUrl}/members`);
    expect(evidence.readData("members").length === 0, "run should start this journey with an empty gym");
    await page.getByTestId("members-empty").waitFor();
    expect((await page.getByTestId("members-count").count()) === 0, "member count shown on an empty gym");
    await evidence.step("empty-state");

    await addMember(page, { name: "First Member", email: "first@example.com", plan: "monthly" });
    await page.getByTestId("members-count").waitFor();
    const one = (await page.getByTestId("members-count").textContent())?.trim();
    expect(one === "1 member", `expected member count "1 member", got ${JSON.stringify(one)}`);
    await evidence.step("one-member-counted");
    await addMember(page, { name: "Second Member", email: "second@example.com", plan: "annual" });
    await page.reload();

    const rows = page.getByTestId("member-row");
    await rows.nth(1).waitFor();
    const names = (await rows.locator("td:first-child").allTextContents()).slice(0, 2);
    expect(JSON.stringify(names) === JSON.stringify(["Second Member", "First Member"]), `expected newest first, got ${JSON.stringify(names)}`);
    const plans = (await rows.locator("td:nth-child(3)").allTextContents()).slice(0, 2);
    expect(JSON.stringify(plans) === JSON.stringify(["Annual", "Monthly"]), `plan labels wrong: ${JSON.stringify(plans)}`);
    expect((await page.getByTestId("members-empty").count()) === 0, "empty state still visible with members");
    const count = (await page.getByTestId("members-count").textContent())?.trim();
    expect(count === "2 members", `expected member count "2 members", got ${JSON.stringify(count)}`);
    const countBox = await page.getByTestId("members-count").boundingBox();
    const tableBox = await page.getByRole("table", { name: "Members" }).boundingBox();
    expect(countBox !== null && tableBox !== null && countBox.y + countBox.height <= tableBox.y, "member count is not above the members table");
    evidence.note("member count after reload", count);
    evidence.note("rows after reload", names);
    await evidence.step("two-members-after-reload");
  },
};
