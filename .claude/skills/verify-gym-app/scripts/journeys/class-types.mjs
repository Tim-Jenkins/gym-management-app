import { signInAsStaff } from "./lib/staff.mjs";

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

async function submit(form, { name, duration, capacity }) {
  await form.getByLabel("Name").fill(name);
  await form.getByLabel("Default duration (minutes)").fill(duration);
  await form.getByLabel("Default capacity").fill(capacity);
  await form.getByRole("button", { name: "Add class type" }).click();
}

async function expectAlert(form, text) {
  await form.getByRole("alert").filter({ hasText: text }).waitFor({ timeout: 10_000 }).catch(async () => {
    const shown = await form.getByRole("alert").allTextContents();
    throw new Error(`expected alert ${JSON.stringify(text)}, got ${JSON.stringify(shown)}`);
  });
}

export default {
  description: "Class types: empty state, add Spin with duration and capacity, field errors for bad input, case-insensitive duplicate refused, list survives a reload.",
  covers: ["src/features/class-types/", "src/app/(staff-portal)/(signed-in)/class-types/"],
  async run({ page, baseUrl, databaseUrl, evidence }) {
    await signInAsStaff({ page, baseUrl, databaseUrl });
    await page.goto(`${baseUrl}/class-types`);
    await page.getByRole("heading", { level: 1, name: "Class types" }).waitFor();
    expect(evidence.readData("class-types").length === 0, "run should start this journey with no class types");
    await page.getByTestId("class-types-empty").waitFor();
    await evidence.step("empty-state");

    const form = page.getByRole("form", { name: "Add class type" });
    await submit(form, { name: "  Spin ", duration: "45", capacity: "20" });
    await form.getByRole("status").filter({ hasText: "Added Spin." }).waitFor();
    const row = page.getByTestId("class-type-row").filter({ hasText: "Spin" });
    await row.waitFor();
    const cells = await row.locator("td").allTextContents();
    expect(JSON.stringify(cells) === JSON.stringify(["Spin", "45 min", "20"]), `Spin row shows ${JSON.stringify(cells)}`);
    expect((await form.getByLabel("Name").inputValue()) === "", "form did not reset after adding");
    const stored = evidence.readData("class-types");
    expect(stored.length === 1, `expected 1 stored class type, found ${stored.length}`);
    expect(
      stored[0].name === "Spin" && stored[0].defaultDurationMinutes === 45 && stored[0].defaultCapacity === 20,
      `stored class type wrong: ${JSON.stringify(stored[0])}`,
    );
    evidence.note("stored class types", stored);
    await evidence.step("spin-added");

    await submit(form, { name: "", duration: "0", capacity: "2.5" });
    await expectAlert(form, "Enter the class type's name");
    await expectAlert(form, "Enter the duration as a whole number of minutes above zero");
    await expectAlert(form, "Enter the capacity as a whole number of places above zero");
    expect(evidence.readData("class-types").length === 1, "an invalid submission changed stored class types");
    await evidence.step("empty-name-zero-duration-fractional-capacity");

    await submit(form, { name: "Yoga", duration: "0x10", capacity: "1e2" });
    await form.getByRole("alert").filter({ hasText: "Enter the class type's name" }).waitFor({ state: "detached" });
    await expectAlert(form, "Enter the duration as a whole number of minutes above zero");
    await expectAlert(form, "Enter the capacity as a whole number of places above zero");
    expect(evidence.readData("class-types").length === 1, "a hex duration or exponent capacity changed stored class types");
    await evidence.step("hex-duration-exponent-capacity");

    await submit(form, { name: "", duration: "", capacity: "" });
    await expectAlert(form, "Enter the class type's name");
    await expectAlert(form, "Enter the duration as a whole number of minutes above zero");
    await expectAlert(form, "Enter the capacity as a whole number of places above zero");
    expect(evidence.readData("class-types").length === 1, "a blank form changed stored class types");
    await evidence.step("blank-form");

    await submit(form, { name: "SPIN", duration: "30", capacity: "10" });
    await expectAlert(form, 'A class type called "Spin" already exists.');
    expect(evidence.readData("class-types").length === 1, "a duplicate name changed stored class types");
    expect((await page.getByTestId("class-type-row").count()) === 1, "duplicate row rendered");
    await evidence.step("duplicate-refused");

    await submit(form, { name: "Yoga", duration: "60", capacity: "12" });
    await form.getByRole("status").filter({ hasText: "Added Yoga." }).waitFor();
    await page.reload();
    const rows = page.getByTestId("class-type-row");
    await rows.nth(1).waitFor();
    const names = await rows.locator("td:first-child").allTextContents();
    expect(JSON.stringify(names) === JSON.stringify(["Spin", "Yoga"]), `expected Spin then Yoga after reload, got ${JSON.stringify(names)}`);
    expect(evidence.readData("class-types").length === 2, "expected 2 stored class types");
    await evidence.step("two-class-types-after-reload");
  },
};
