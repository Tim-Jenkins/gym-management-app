import { randomUUID } from "node:crypto";

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

const PHONE = { width: 390, height: 844 };
const COOKIE = "portal-member";

async function addMember(page, baseUrl, name, email) {
  await page.goto(`${baseUrl}/members`);
  const form = page.getByRole("form", { name: "Add member" });
  await form.getByLabel("Name").fill(name);
  await form.getByLabel("Email").fill(email);
  await form.getByLabel("Membership").selectOption("none");
  await form.getByRole("button", { name: "Add member" }).click();
  await form.getByRole("status").filter({ hasText: `Added ${name}.` }).waitFor();
}

async function expectSignInList(page, baseUrl, why) {
  await page.waitForURL(`${baseUrl}/portal`).catch(() => {
    throw new Error(`${why}: expected the sign-in list at /portal, got ${page.url()}`);
  });
  await page.getByRole("heading", { level: 1, name: "Who are you?" }).waitFor();
}

async function expectPhoneLayout(page, where) {
  const { scrollWidth, innerWidth } = await page.evaluate(
    "({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth })",
  );
  expect(scrollWidth <= innerWidth, `${where} scrolls sideways on a phone: ${scrollWidth}px wide in a ${innerWidth}px viewport`);
  expect((await page.getByRole("navigation", { name: "Main" }).count()) === 0, `${where} shows the staff portal's Main nav`);
}

async function portalCookie(page) {
  return (await page.context().cookies()).find((cookie) => cookie.name === COOKIE);
}

export default {
  description: "Member portal shell at phone size: two doors on /, pick who you are, signed-in home, switch member, sign out, unknown cookies count as signed out, web app manifest.",
  covers: ["src/features/member-portal/", "src/app/(member-portal)/", "src/app/icon.svg"],
  async run({ page, baseUrl, evidence }) {
    await page.setViewportSize(PHONE);

    await page.goto(`${baseUrl}/portal/home`);
    await expectSignInList(page, baseUrl, "signed-out visit to /portal/home");
    await page.getByText("No members yet").waitFor();
    await expectPhoneLayout(page, "empty sign-in list");
    await evidence.step("signed-out-empty-gym");

    await addMember(page, baseUrl, "Ada Lovelace", "ada@example.com");
    await addMember(page, baseUrl, "Grace Hopper", "grace@example.com");
    const stored = evidence.readData("members");
    const ada = stored.find((m) => m.email === "ada@example.com");
    const grace = stored.find((m) => m.email === "grace@example.com");
    expect(ada !== undefined && grace !== undefined, "members added through the staff form were not stored");

    await page.goto(baseUrl);
    await page.getByRole("link", { name: "Member portal" }).click();
    await expectSignInList(page, baseUrl, "Member portal door");
    const choices = page.getByRole("form", { name: "Who are you?" }).getByRole("button");
    const names = (await choices.allTextContents()).map((text) => text.trim()).sort();
    expect(JSON.stringify(names) === JSON.stringify(["Ada Lovelace", "Grace Hopper"]), `sign-in list shows ${JSON.stringify(names)}`);
    const tapHeight = (await choices.first().boundingBox())?.height ?? 0;
    expect(tapHeight >= 44, `member buttons are ${tapHeight}px tall; phone tap targets need at least 44px`);
    await expectPhoneLayout(page, "sign-in list");
    await evidence.step("sign-in-list");

    const manifestHref = await page.locator('link[rel="manifest"]').getAttribute("href");
    expect(manifestHref !== null, "the portal page does not link a web app manifest");
    const manifestResponse = await page.request.get(new URL(manifestHref, page.url()).href);
    expect(manifestResponse.ok(), `manifest ${manifestHref} returned HTTP ${manifestResponse.status()}`);
    const manifest = await manifestResponse.json();
    expect(manifest.start_url === "/portal/home", `manifest start_url is ${JSON.stringify(manifest.start_url)}`);
    expect(manifest.scope === "/portal", `manifest scope is ${JSON.stringify(manifest.scope)}`);
    expect(manifest.display === "standalone", `manifest display is ${JSON.stringify(manifest.display)}`);
    expect(typeof manifest.name === "string" && manifest.name.length > 0, "manifest has no name");
    expect(Array.isArray(manifest.icons) && manifest.icons.length > 0, "manifest has no icons");
    for (const icon of manifest.icons) {
      const iconResponse = await page.request.get(new URL(icon.src, page.url()).href);
      expect(iconResponse.ok(), `manifest icon ${icon.src} returned HTTP ${iconResponse.status()}`);
    }
    evidence.note("manifest", manifest);

    await choices.filter({ hasText: "Grace Hopper" }).click();
    await page.waitForURL(`${baseUrl}/portal/home`);
    await page.getByText("Signed in as Grace Hopper").waitFor();
    await expectPhoneLayout(page, "portal home");
    const cookie = await portalCookie(page);
    expect(cookie !== undefined && cookie.value === grace.id, `sign-in cookie is ${JSON.stringify(cookie)}, expected Grace's member id`);
    expect(cookie.httpOnly, "the sign-in cookie is readable from page scripts");
    await evidence.step("signed-in-grace");

    await page.reload();
    await page.getByText("Signed in as Grace Hopper").waitFor();

    await page.getByRole("navigation", { name: "Portal" }).getByRole("link", { name: "Switch member" }).click();
    await expectSignInList(page, baseUrl, "Switch member");
    await evidence.step("switch-member");
    await choices.filter({ hasText: "Ada Lovelace" }).click();
    await page.waitForURL(`${baseUrl}/portal/home`);
    await page.getByText("Signed in as Ada Lovelace").waitFor();
    expect((await page.getByText("Grace Hopper").count()) === 0, "home still shows Grace after switching to Ada");
    expect((await portalCookie(page))?.value === ada.id, "switching did not replace the sign-in cookie with Ada's id");
    await evidence.step("signed-in-ada");

    await page.getByRole("navigation", { name: "Portal" }).getByRole("button", { name: "Sign out" }).click();
    await expectSignInList(page, baseUrl, "Sign out");
    expect((await portalCookie(page)) === undefined, "sign out left the sign-in cookie behind");
    await page.goto(`${baseUrl}/portal/home`);
    await expectSignInList(page, baseUrl, "visit to /portal/home after signing out");
    await evidence.step("signed-out");

    const cookieUrl = `${baseUrl}/portal`;
    for (const value of [randomUUID(), "not-a-member-id"]) {
      await page.context().addCookies([{ name: COOKIE, value, url: cookieUrl }]);
      await page.goto(`${baseUrl}/portal/home`);
      await expectSignInList(page, baseUrl, `visit with cookie ${JSON.stringify(value)}`);
      expect((await page.getByText("Signed in as").count()) === 0, `cookie ${JSON.stringify(value)} counted as signed in`);
    }
    await evidence.step("unknown-cookie-is-signed-out");

    const longName = `Wolfeschlegelsteinhausenbergerdorff${"x".repeat(80)}`;
    await addMember(page, baseUrl, longName, "long@example.com");
    await page.goto(`${baseUrl}/portal`);
    await expectPhoneLayout(page, "sign-in list with a 115-character unbroken name");
    await choices.filter({ hasText: longName }).click();
    await page.waitForURL(`${baseUrl}/portal/home`);
    await page.getByText(`Signed in as ${longName}`).waitFor();
    await expectPhoneLayout(page, "portal home for a 115-character unbroken name");
    await evidence.step("long-name-fits-phone");
  },
};
