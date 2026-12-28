import { signInAsStaff } from "./lib/staff.mjs";

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

export default {
  description: "Signed out, the home page sends you to staff sign-in, which offers the member portal. Signed in, home offers the Staff portal and Member portal doors, and the main nav reaches Members, Class types, Sessions and Staff.",
  covers: ["src/app/(staff-portal)/(signed-in)/page.tsx", "src/app/(staff-portal)/layout.tsx", "src/app/(staff-portal)/(signed-in)/layout.tsx", "src/app/(staff-portal)/sign-in/", "src/app/globals.css", "src/app/icon.svg"],
  async run({ page, baseUrl, databaseUrl, evidence }) {
    await page.goto(baseUrl);
    await page.waitForURL(`${baseUrl}/sign-in`);
    await page.getByRole("heading", { level: 1, name: "Staff sign in" }).waitFor();
    expect((await page.getByRole("navigation", { name: "Main" }).count()) === 0, "staff sign-in shows the Main nav to someone signed out");
    await page.getByRole("link", { name: "member portal" }).click();
    await page.waitForURL(`${baseUrl}/portal`);
    await page.getByRole("heading", { level: 1, name: "Sign in" }).waitFor();
    await evidence.step("signed-out-home-goes-to-sign-in");

    await signInAsStaff({ page, baseUrl, databaseUrl });
    await page.goto(baseUrl);
    await page.getByRole("heading", { level: 1, name: "Gym Management" }).waitFor();
    const navLinks = (await page.getByRole("navigation", { name: "Main" }).getByRole("link").allTextContents()).map((text) => text.trim());
    expect(JSON.stringify(navLinks) === JSON.stringify(["Home", "Members", "Class types", "Sessions", "Staff"]), `main nav shows ${JSON.stringify(navLinks)}`);
    await evidence.step("home");

    const doors = page.getByRole("navigation", { name: "Portals" });
    await doors.getByRole("link", { name: "Staff portal" }).click();
    await page.waitForURL(`${baseUrl}/members`);
    await page.getByRole("heading", { level: 1, name: "Members" }).waitFor();
    await evidence.step("staff-portal-door");

    await page.goto(baseUrl);
    await doors.getByRole("link", { name: "Member portal" }).click();
    await page.waitForURL(`${baseUrl}/portal`);
    await page.getByRole("heading", { level: 1, name: "Sign in" }).waitFor();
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

    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Staff" }).click();
    await page.waitForURL(`${baseUrl}/staff`);
    await page.getByRole("heading", { level: 1, name: "Staff" }).waitFor();
    await evidence.step("staff-via-nav");
  },
};
