function expect(condition, message) {
  if (!condition) throw new Error(message);
}

export default {
  description: "Home page loads and the main nav reaches Members, Class types and Sessions.",
  covers: ["src/app/page.tsx", "src/app/layout.tsx", "src/app/globals.css", "src/app/icon.svg"],
  async run({ page, baseUrl, evidence }) {
    await page.goto(baseUrl);
    await page.getByRole("heading", { level: 1, name: "Gym Management" }).waitFor();
    await evidence.step("home");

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
