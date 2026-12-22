function expect(condition, message) {
  if (!condition) throw new Error(message);
}

const CREDITS_ERROR = "Enter the number of credits as a whole number from 1 to 50";

function studioToday() {
  const date = new Date();
  return `${String(date.getFullYear())}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function formatDate(isoDate) {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${isoDate}T00:00:00.000Z`));
}

async function text(page, testId) {
  return (await page.getByTestId(testId).textContent())?.trim();
}

async function sell(form, credits) {
  await form.getByLabel("Credits").fill(credits);
  await form.getByRole("button", { name: "Sell class pack" }).click();
}

async function expectAlert(form, message) {
  await form.getByRole("alert").filter({ hasText: message }).waitFor({ timeout: 10_000 }).catch(async () => {
    const shown = await form.getByRole("alert").allTextContents();
    throw new Error(`expected alert ${JSON.stringify(message)}, got ${JSON.stringify(shown)}`);
  });
}

export default {
  description: "From a member's page staff sell class packs of 1-50 credits; bad sizes are refused; the page shows the total balance and each pack's remaining credits.",
  covers: ["src/features/class-packs/", "src/app/(staff-portal)/members/[id]/"],
  async run({ page, baseUrl, evidence }) {
    await page.goto(`${baseUrl}/members`);
    const addMember = page.getByRole("form", { name: "Add member" });
    await addMember.getByLabel("Name").fill("Mary Jackson");
    await addMember.getByLabel("Email").fill("mary@example.com");
    await addMember.getByLabel("Membership").selectOption("none");
    await addMember.getByRole("button", { name: "Add member" }).click();
    await addMember.getByRole("status").filter({ hasText: "Added Mary Jackson." }).waitFor();
    await page.getByRole("table", { name: "Members" }).getByRole("link", { name: "Mary Jackson" }).click();
    await page.getByRole("heading", { level: 1, name: "Mary Jackson" }).waitFor();
    const member = evidence.readData("members").find((m) => m.email === "mary@example.com");
    expect(member !== undefined, "member was not stored");

    await page.getByRole("heading", { level: 2, name: "Class packs" }).waitFor();
    expect((await text(page, "credit-balance")) === "0 credits", `a member with no packs shows ${JSON.stringify(await text(page, "credit-balance"))}`);
    await page.getByTestId("class-packs-empty").waitFor();
    await evidence.step("no-packs");

    const form = page.getByRole("form", { name: "Sell class pack" });
    for (const bad of ["0", "51", "2.5", "1e2", ""]) {
      await sell(form, bad);
      await expectAlert(form, CREDITS_ERROR);
      expect(evidence.readData("class-packs").length === 0, `a pack of ${JSON.stringify(bad)} credits was stored`);
      expect((await text(page, "credit-balance")) === "0 credits", `a pack of ${JSON.stringify(bad)} changed the balance`);
    }
    await evidence.step("bad-sizes-refused");

    await sell(form, " 10 ");
    await form.getByRole("status").filter({ hasText: "Sold a pack of 10 credits." }).waitFor();
    await page.getByTestId("credit-balance").filter({ hasText: /^10 credits$/ }).waitFor();
    expect((await form.getByLabel("Credits").inputValue()) === "", "form did not reset after selling");
    await evidence.step("ten-credit-pack-sold");

    await sell(form, "1");
    await form.getByRole("status").filter({ hasText: "Sold a pack of 1 credit." }).waitFor();
    await page.getByTestId("credit-balance").filter({ hasText: /^11 credits$/ }).waitFor();
    await sell(form, "50");
    await form.getByRole("status").filter({ hasText: "Sold a pack of 50 credits." }).waitFor();
    await page.getByTestId("credit-balance").filter({ hasText: /^61 credits$/ }).waitFor();

    await page.reload();
    await page.getByTestId("credit-balance").filter({ hasText: /^61 credits$/ }).waitFor();
    const rows = page.getByTestId("class-pack-row");
    await rows.nth(2).waitFor();
    const remaining = await rows.locator('[data-testid="class-pack-remaining"]').allTextContents();
    expect(JSON.stringify(remaining) === JSON.stringify(["10 of 10", "1 of 1", "50 of 50"]), `pack rows show remaining ${JSON.stringify(remaining)}`);
    const sold = await rows.locator("td:first-child").allTextContents();
    const today = formatDate(studioToday());
    expect(sold.length === 3 && sold.every((cell) => cell.trim() === today), `packs sold today show sold dates ${JSON.stringify(sold)}, expected ${today}`);

    const stored = evidence.readData("class-packs");
    evidence.note("stored class packs", stored);
    expect(stored.length === 3, `expected 3 stored packs, found ${stored.length}`);
    expect(
      stored.every((pack) => pack.memberId === member.id && pack.creditsUsed === 0),
      "stored packs belong to the wrong member or start with used credits",
    );
    expect(JSON.stringify(stored.map((pack) => pack.credits)) === JSON.stringify([10, 1, 50]), "stored pack sizes are wrong");
    await evidence.step("three-packs-after-reload");
  },
};
