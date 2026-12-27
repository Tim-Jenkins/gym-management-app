import { randomUUID } from "node:crypto";
import { PASSWORD, signUp } from "./lib/members.mjs";
import { signInAsStaff } from "./lib/staff.mjs";

const MEMBER_SESSION_COOKIE = "better-auth.session_token";

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

const PHONE = { width: 390, height: 844 };
const OLD_PICKER_COOKIE = "portal-member";

async function expectSignIn(page, baseUrl, why) {
  await page.waitForURL(`${baseUrl}/portal`).catch(() => {
    throw new Error(`${why}: expected the sign-in page at /portal, got ${page.url()}`);
  });
  await page.getByRole("heading", { level: 1, name: "Sign in" }).waitFor();
}

async function expectPhoneLayout(page, where) {
  const { scrollWidth, innerWidth } = await page.evaluate(
    "({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth })",
  );
  expect(scrollWidth <= innerWidth, `${where} scrolls sideways on a phone: ${scrollWidth}px wide in a ${innerWidth}px viewport`);
  expect((await page.getByRole("navigation", { name: "Main" }).count()) === 0, `${where} shows the staff portal's Main nav`);
}

async function sessionCookie(page) {
  return (await page.context().cookies()).find((cookie) => cookie.name === MEMBER_SESSION_COOKIE);
}

export default {
  description:
    "Member portal shell at phone size: two doors on /, sign in with email and password, signed-in home, sign out, web app manifest. Nothing lets someone act as a member without signing in as them: the old pick-your-name list is gone, the old member-id cookie and a member id in the URL are ignored (signed out or signed in as someone else), and a forged session cookie counts as signed out.",
  covers: ["src/features/member-portal/", "src/app/(member-portal)/", "src/app/icon.svg", "src/lib/server/auth.ts"],
  async run({ page, baseUrl, databaseUrl, evidence }) {
    await signInAsStaff({ page, baseUrl, databaseUrl });
    await page.setViewportSize(PHONE);

    await page.goto(`${baseUrl}/portal/home`);
    await expectSignIn(page, baseUrl, "signed-out visit to /portal/home");
    await expectPhoneLayout(page, "sign-in page");
    await evidence.step("signed-out-sign-in-page");

    const ada = await signUp(page, baseUrl, evidence, { name: "Ada Lovelace", email: "ada@example.com" });
    const grace = await signUp(page, baseUrl, evidence, { name: "Grace Hopper", email: "grace@example.com" });

    await page.goto(baseUrl);
    await page.getByRole("link", { name: "Member portal" }).click();
    await expectSignIn(page, baseUrl, "Member portal door");
    const form = page.getByRole("form", { name: "Sign in" });
    expect((await page.getByRole("form", { name: "Who are you?" }).count()) === 0, "the old pick-your-name list is still on /portal");
    for (const name of ["Ada Lovelace", "Grace Hopper"]) expect((await page.getByText(name).count()) === 0, `the sign-in page shows the member name ${name}`);
    const tapHeight = (await form.getByRole("button", { name: "Sign in" }).boundingBox())?.height ?? 0;
    expect(tapHeight >= 44, `the Sign in button is ${tapHeight}px tall; phone tap targets need at least 44px`);
    const fieldHeight = (await form.getByLabel("Email").boundingBox())?.height ?? 0;
    expect(fieldHeight >= 44, `the Email field is ${fieldHeight}px tall; phone tap targets need at least 44px`);
    await expectPhoneLayout(page, "sign-in page");
    await evidence.step("sign-in-page-lists-no-one");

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

    const cookieUrl = `${baseUrl}/portal`;
    for (const value of [ada.id, grace.id, randomUUID(), "not-a-member-id"]) {
      await page.context().addCookies([{ name: OLD_PICKER_COOKIE, value, url: cookieUrl }]);
      await page.goto(`${baseUrl}/portal/home`);
      await expectSignIn(page, baseUrl, `signed-out visit with the old cookie ${OLD_PICKER_COOKIE}=${value}`);
      expect((await page.getByText("Signed in as").count()) === 0, `the old cookie ${JSON.stringify(value)} counted as signed in`);
    }
    for (const path of [`/portal/home?memberId=${ada.id}`, `/portal/bookings?memberId=${ada.id}`, `/portal/membership?member=${ada.id}`]) {
      await page.goto(`${baseUrl}${path}`);
      await expectSignIn(page, baseUrl, `signed-out visit to ${path}`);
    }
    await page.context().clearCookies();
    await evidence.step("old-picker-cookie-and-member-ids-are-signed-out");

    await form.getByLabel("Email").fill("grace@example.com");
    await form.getByLabel("Password").fill(PASSWORD);
    await form.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL(`${baseUrl}/portal/home`);
    await page.getByText("Signed in as Grace Hopper").waitFor();
    await expectPhoneLayout(page, "portal home");
    const cookie = await sessionCookie(page);
    expect(cookie !== undefined && cookie.httpOnly, `the session cookie is ${JSON.stringify(cookie)}; it must exist and be httpOnly`);
    expect(!cookie.value.includes(grace.id), "the session cookie holds Grace's member id");
    const navLinks = (await page.getByRole("navigation", { name: "Portal" }).getByRole("link").allTextContents()).map((text) => text.trim());
    expect(JSON.stringify(navLinks) === JSON.stringify(["Home", "Schedule", "My bookings", "Membership"]), `portal nav shows ${JSON.stringify(navLinks)}`);
    await evidence.step("signed-in-grace");

    await page.reload();
    await page.getByText("Signed in as Grace Hopper").waitFor();
    await page.goto(`${baseUrl}/portal`);
    await page.waitForURL(`${baseUrl}/portal/home`);

    await page.context().addCookies([{ name: OLD_PICKER_COOKIE, value: ada.id, url: cookieUrl }]);
    await page.goto(`${baseUrl}/portal/home?memberId=${ada.id}`);
    await page.getByText("Signed in as Grace Hopper").waitFor();
    expect((await page.getByText("Ada Lovelace").count()) === 0, "Grace's home shows Ada after Ada's id was put in the old cookie and the URL");
    await page.goto(`${baseUrl}/portal/membership?memberId=${ada.id}`);
    await page.getByRole("heading", { level: 1, name: "Membership" }).waitFor();
    expect((await page.getByText("Ada Lovelace").count()) === 0, "Grace's membership page shows Ada");
    await evidence.step("another-members-id-is-ignored");

    await page.getByRole("navigation", { name: "Portal" }).getByRole("button", { name: "Sign out" }).click();
    await expectSignIn(page, baseUrl, "Sign out");
    expect((await sessionCookie(page)) === undefined, "sign out left the session cookie behind");
    await page.goto(`${baseUrl}/portal/home`);
    await expectSignIn(page, baseUrl, "visit to /portal/home after signing out");
    await evidence.step("signed-out");

    const { name: sessionCookieName } = cookie;
    for (const value of [cookie.value, `${randomUUID()}.forged`, "not-a-session"]) {
      await page.context().addCookies([{ name: sessionCookieName, value, url: baseUrl }]);
      await page.goto(`${baseUrl}/portal/home`);
      await expectSignIn(page, baseUrl, `visit with session cookie ${JSON.stringify(value)}`);
    }
    await page.context().clearCookies();
    await evidence.step("signed-out-and-forged-session-cookies-are-signed-out");

    const longName = `Wolfeschlegelsteinhausenbergerdorff${"x".repeat(80)}`;
    await signUp(page, baseUrl, evidence, { name: longName, email: "long@example.com", keepSignedIn: true });
    await expectPhoneLayout(page, "portal home for a 115-character unbroken name");
    await evidence.step("long-name-fits-phone");
  },
};
