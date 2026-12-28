import { isoDateInDays } from "./lib/studio-clock.mjs";
import { signUp, startMembershipAsStaff } from "./lib/members.mjs";
import { signInAsStaff } from "./lib/staff.mjs";

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

function formatDate(isoDate) {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${isoDate}T00:00:00.000Z`));
}

async function text(page, testId) {
  return (await page.getByTestId(testId).textContent())?.trim();
}

export default {
  description: "A member's name in the list opens their page, which shows their membership, start date and whether it is active.",
  covers: ["src/features/members/", "src/app/(staff-portal)/(signed-in)/members/"],
  async run({ page, baseUrl, databaseUrl, evidence }) {
    await signInAsStaff({ page, baseUrl, databaseUrl });
    const startsOn = isoDateInDays(10);
    const katherine = await signUp(page, baseUrl, evidence, { name: "Katherine Johnson", email: "katherine@example.com" });
    await startMembershipAsStaff(page, baseUrl, katherine, { plan: "annual", startsOn });
    await page.goto(`${baseUrl}/members`);

    await page.getByRole("table", { name: "Members" }).getByRole("link", { name: "Katherine Johnson" }).click();
    const stored = evidence.readData("members").find((m) => m.email === "katherine@example.com");
    expect(stored !== undefined, "member was not stored");
    await page.waitForURL(`${baseUrl}/members/${stored.id}`);
    await page.getByRole("heading", { level: 1, name: "Katherine Johnson" }).waitFor();
    expect((await text(page, "member-email")) === "katherine@example.com", "member page shows the wrong email");
    expect((await text(page, "member-membership")) === "Annual", "member page does not show the Annual membership");
    expect((await text(page, "member-start-date")) === formatDate(startsOn), "member page shows the wrong start date");
    const status = await text(page, "member-status");
    expect(status === `Starts ${formatDate(startsOn)}`, `a membership starting in 10 days shows status ${JSON.stringify(status)}`);
    const joined = await text(page, "member-joined");
    expect(joined === formatDate(isoDateInDays(0)), `a member added today shows joined ${JSON.stringify(joined)}`);
    await evidence.step("future-membership");

    await page.getByRole("link", { name: "All members" }).click();
    await page.waitForURL(`${baseUrl}/members`);
    await signUp(page, baseUrl, evidence, { name: "Dorothy Vaughan", email: "dorothy@example.com" });
    await page.goto(`${baseUrl}/members`);
    await page.getByRole("table", { name: "Members" }).getByRole("link", { name: "Dorothy Vaughan" }).click();
    await page.getByRole("heading", { level: 1, name: "Dorothy Vaughan" }).waitFor();
    expect((await text(page, "member-membership")) === "No membership", "member page does not say there is no membership");
    expect((await page.getByTestId("member-start-date").count()) === 0, "member with no membership shows a start date");
    expect((await text(page, "member-status")) === "No membership", "member with no membership shows a status");
    await evidence.step("no-membership");
  },
};
