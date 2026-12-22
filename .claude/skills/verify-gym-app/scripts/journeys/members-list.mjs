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

async function cellsOf(row) {
  return {
    membership: (await row.getByTestId("member-membership").textContent())?.trim(),
    startDate: (await row.getByTestId("member-start-date").textContent())?.trim(),
    status: (await row.getByTestId("member-status").textContent())?.trim(),
  };
}

async function addMember(page, { name, email, plan, startsOn }) {
  const form = page.getByRole("form", { name: "Add member" });
  await form.getByLabel("Name").fill(name);
  await form.getByLabel("Email").fill(email);
  await form.getByLabel("Membership").selectOption(plan);
  if (startsOn !== undefined) await form.getByLabel("Start date").fill(startsOn);
  await form.getByRole("button", { name: "Add member" }).click();
  await form.getByRole("status").filter({ hasText: `Added ${name}.` }).waitFor();
}

export default {
  description: "Empty state and no count on a fresh gym; new members list newest first, counted, with membership, start date and status, and survive a reload.",
  covers: ["src/features/members/", "src/app/(staff-portal)/members/"],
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
    await addMember(page, { name: "Second Member", email: "second@example.com", plan: "annual", startsOn: "2020-01-01" });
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

    const today = isoDateInDays(0);
    const firstCells = await cellsOf(rows.filter({ hasText: "first@example.com" }));
    expect(
      JSON.stringify(firstCells) === JSON.stringify({ membership: "Monthly", startDate: formatDate(today), status: "Active" }),
      `a membership starting today (the form's default start date) should be active: ${JSON.stringify(firstCells)}`,
    );
    const secondCells = await cellsOf(rows.filter({ hasText: "second@example.com" }));
    expect(
      JSON.stringify(secondCells) === JSON.stringify({ membership: "Annual", startDate: "1 Jan 2020", status: "Active" }),
      `a membership that started in the past should be active: ${JSON.stringify(secondCells)}`,
    );

    const tomorrow = isoDateInDays(1);
    await addMember(page, { name: "Future Member", email: "future@example.com", plan: "monthly", startsOn: tomorrow });
    await addMember(page, { name: "Pack Member", email: "pack@example.com", plan: "none" });
    await page.reload();
    await rows.nth(3).waitFor();
    const futureCells = await cellsOf(rows.filter({ hasText: "future@example.com" }));
    expect(
      JSON.stringify(futureCells) === JSON.stringify({ membership: "Monthly", startDate: formatDate(tomorrow), status: `Starts ${formatDate(tomorrow)}` }),
      `a membership starting tomorrow should not be active yet: ${JSON.stringify(futureCells)}`,
    );
    const packCells = await cellsOf(rows.filter({ hasText: "pack@example.com" }));
    expect(
      JSON.stringify(packCells) === JSON.stringify({ membership: "No membership", startDate: "", status: "No membership" }),
      `a member with no membership shows ${JSON.stringify(packCells)}`,
    );
    const joined = await rows.locator('[data-testid="member-joined"]').allTextContents();
    expect(joined.length === 4 && joined.every((cell) => cell.trim() === today), `members added today show joined dates ${JSON.stringify(joined)}, expected ${today}`);
    const stored = evidence.readData("members");
    expect(stored.find((m) => m.email === "first@example.com")?.membership?.startsOn === today, "first member's start date was not stored as today");
    expect(stored.find((m) => m.email === "pack@example.com")?.membership === null, "member without a membership stored with one");
    evidence.note("statuses", { firstCells, secondCells, futureCells, packCells });
    await evidence.step("membership-statuses");
  },
};
