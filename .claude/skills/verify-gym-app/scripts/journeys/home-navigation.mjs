function expect(condition, message) {
  if (!condition) throw new Error(message);
}

export default {
  description: "Home page offers the Staff portal and Member portal doors, and the main nav reaches Members, Class types and Sessions.",
  covers: ["src/app/(staff-portal)/page.tsx", "src/app/(staff-portal)/layout.tsx", "src/app/globals.css", "src/app/icon.svg"],
  async run({ page, baseUrl, evidence }) {
    await page.goto(baseUrl);
    await page.getByRole("heading", { level: 1, name: "Gym Management" }).waitFor();
    const navLinks = (await page.getByRole("navigation", { name: "Main" }).getByRole("link").allTextContents()).map((text) => text.trim());
    expect(JSON.stringify(navLinks) === JSON.stringify(["Home", "Members", "Class types", "Sessions"]), `main nav shows ${JSON.stringify(navLinks)}`);
    await evidence.step("home");

    const doors = page.getByRole("navigation", { name: "Portals" });
    await doors.getByRole("link", { name: "Staff portal" }).click();
    await page.waitForURL(`${baseUrl}/members`);
    await page.getByRole("heading", { level: 1, name: "Members" }).waitFor();
    await evidence.step("staff-portal-door");

    await page.goto(baseUrl);
    await doors.getByRole("link", { name: "Member portal" }).click();
    await page.waitForURL(`${baseUrl}/portal`);
    await page.getByRole("heading", { level: 1, name: "Who are you?" }).waitFor();
    expect((await page.getByRole("navigation", { name: "Main" }).count()) === 0, "the member portal shows the staff portal's Main nav");
    await evidence.step("member-portal-door");

    await page.goto(baseUrl);

    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Members" }).click();
    await page.waitForURL(`${baseUrl}/members`);
    await page.getByRole("heading", { level: 1, name: "Members" }).waitFor();
    await evidence.step("members-via-nav");

    await page.goto(baseUrl);
    await page.getByRole("link", { name: "your members" }).click();
    await page.waitForURL(`${baseUrl}/members`);
    expect(new URL(page.url()).pathname === "/members", "home link did not land on /members");
    await evidence.step("members-via-home-link");

    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Class types" }).click();
    await page.waitForURL(`${baseUrl}/class-types`);
    await page.getByRole("heading", { level: 1, name: "Class types" }).waitFor();
    await evidence.step("class-types-via-nav");

    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Sessions" }).click();
    await page.waitForURL(`${baseUrl}/sessions`);
    await page.getByRole("heading", { level: 1, name: "Sessions" }).waitFor();
    await evidence.step("sessions-via-nav");
  },
};
