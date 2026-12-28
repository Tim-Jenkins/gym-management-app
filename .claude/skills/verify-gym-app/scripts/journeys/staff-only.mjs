import { randomUUID } from "node:crypto";
import { PASSWORD, signUp } from "./lib/members.mjs";
import { signInAsStaff, STAFF } from "./lib/staff.mjs";

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

const MEMBER_COOKIE = "better-auth.session_token";
const STAFF_COOKIE = "gym-staff.session_token";

function staffUrls({ memberId, sessionId }) {
  return ["/", "/members", `/members/${memberId}`, "/class-types", "/sessions", `/sessions/${sessionId}`, "/staff", `/members/${randomUUID()}`];
}

async function expectEveryStaffUrlRefused(page, baseUrl, urls, who) {
  for (const url of urls) {
    await page.goto(`${baseUrl}${url}`);
    await page.waitForURL(`${baseUrl}/sign-in`).catch(() => {
      throw new Error(`${who} visiting ${url} was not sent to staff sign-in (at ${page.url()})`);
    });
    await page.getByRole("heading", { level: 1, name: "Staff sign in" }).waitFor();
    expect((await page.getByRole("navigation", { name: "Main" }).count()) === 0, `${who} sees the staff Main nav at ${url}`);
  }
}

async function captureAction(page, submit) {
  let captured;
  const handler = async (route) => {
    const request = route.request();
    const headers = request.headers();
    if (request.method() === "POST" && headers["next-action"] !== undefined && captured === undefined) {
      captured = { url: request.url(), headers, body: request.postDataBuffer() };
      await route.abort();
      return;
    }
    await route.continue();
  };
  await page.route("**/*", handler);
  await submit();
  for (let waited = 0; captured === undefined && waited < 100; waited += 1) await page.waitForTimeout(100);
  await page.unroute("**/*", handler);
  expect(captured !== undefined, "no server action request was captured");
  return captured;
}

async function replay(context, action) {
  const headers = Object.fromEntries(Object.entries(action.headers).filter(([name]) => !["cookie", "content-length", "host"].includes(name.toLowerCase())));
  const response = await context.request.post(action.url, { headers, data: action.body, maxRedirects: 0 });
  return { status: response.status(), redirect: response.headers()["x-action-redirect"] ?? response.headers().location ?? null };
}

export default {
  description:
    "Staff only: signed out, signed in as a member, and with a member's session put in the staff cookie, every staff URL sends you to staff sign-in and replayed staff server actions (add class type, add staff account, load demo data, including into an empty gym) store nothing and are sent to staff sign-in; the same replay from staff stores. Staff can't sign in to the member portal.",
  covers: ["src/features/staff/", "src/app/(staff-portal)/", "src/lib/server/auth.ts", "src/features/class-types/server/actions.ts", "src/features/demo-data/server/actions.ts"],
  async run({ page, baseUrl, databaseUrl, evidence }) {
    const browser = page.context().browser();
    const signedOut = await browser.newContext();
    const memberContext = await browser.newContext();
    try {
      const signedOutPage = await signedOut.newPage();
      const ids = { memberId: randomUUID(), sessionId: randomUUID() };
      await expectEveryStaffUrlRefused(page, baseUrl, staffUrls(ids), "someone signed out");
      await evidence.step("signed-out-sent-to-sign-in");

      await signInAsStaff({ page, baseUrl, databaseUrl });
      const capturePage = await page.context().newPage();
      await capturePage.goto(`${baseUrl}/class-types`);
      const addClassType = capturePage.getByRole("form", { name: "Add class type" });
      await addClassType.getByLabel("Name").fill("Replay Yoga");
      await addClassType.getByLabel("Default duration (minutes)").fill("60");
      await addClassType.getByLabel("Default capacity").fill("12");
      const classTypeAction = await captureAction(capturePage, () => addClassType.getByRole("button", { name: "Add class type" }).click());

      await capturePage.goto(`${baseUrl}/staff`);
      const addStaff = capturePage.getByRole("form", { name: "Add staff account" });
      await addStaff.getByLabel("Name").fill("Eve Intruder");
      await addStaff.getByLabel("Email").fill("eve@intruder.example");
      const staffAction = await captureAction(capturePage, () => addStaff.getByRole("button", { name: "Add staff account" }).click());

      await capturePage.goto(baseUrl);
      const demoAction = await captureAction(capturePage, () => capturePage.getByRole("form", { name: "Load demo data" }).getByRole("button", { name: "Load demo data" }).click());
      expect(evidence.readData("class_types").length === 0 && evidence.readData("accounts").length === 1, "a captured action ran before it was replayed");
      await capturePage.close();

      const demoIntoEmptyGym = await replay(signedOut, demoAction);
      evidence.note("signed-out replay of Load demo data into an empty gym", demoIntoEmptyGym);
      expect(evidence.readData("members").length === 0 && evidence.readData("class_types").length === 0, "a signed-out replay of Load demo data loaded demo data into the empty gym");
      expect(demoIntoEmptyGym.redirect?.includes("/sign-in") === true, `a signed-out replay of Load demo data into an empty gym was not sent to staff sign-in (redirect ${demoIntoEmptyGym.redirect})`);

      const memberPage = await memberContext.newPage();
      const member = await signUp(memberPage, baseUrl, evidence, { name: "Mo Member", email: "mo@example.com", keepSignedIn: true });
      await expectEveryStaffUrlRefused(memberPage, baseUrl, staffUrls({ memberId: member.id, sessionId: ids.sessionId }), "a signed-in member");
      evidence.note("a signed-in member was sent to staff sign-in from", staffUrls({ memberId: member.id, sessionId: ids.sessionId }));

      const memberToken = (await memberContext.cookies()).find((cookie) => cookie.name === MEMBER_COOKIE);
      expect(memberToken !== undefined, "the signed-in member has no session cookie");
      await memberContext.addCookies([{ name: STAFF_COOKIE, value: memberToken.value, url: baseUrl, httpOnly: true, sameSite: "Lax" }]);
      await expectEveryStaffUrlRefused(memberPage, baseUrl, staffUrls({ memberId: member.id, sessionId: ids.sessionId }), "a member with their session in the staff cookie");
      evidence.note("a member with their session in the staff cookie was sent to staff sign-in", true);

      const replays = {};
      for (const [who, context] of [
        ["signed out", signedOut],
        ["member with their session in both cookies", memberContext],
      ]) {
        replays[who] = {
          classType: await replay(context, classTypeAction),
          staff: await replay(context, staffAction),
          demo: await replay(context, demoAction),
        };
        expect(evidence.readData("class_types").length === 0, `a ${who} replay of Add class type stored a class type`);
        expect(evidence.readData("accounts").filter((account) => account.kind === "staff").length === 1, `a ${who} replay of Add staff account stored a staff account`);
        expect(evidence.readData("members").length === 1, `a ${who} replay of Load demo data loaded members`);
        expect(replays[who].demo.redirect?.includes("/sign-in") === true, `a ${who} replay of Load demo data was not sent to staff sign-in (redirect ${replays[who].demo.redirect})`);
      }
      evidence.note("refused replays", replays);
      for (const [who, results] of Object.entries(replays)) {
        for (const [action, result] of Object.entries(results)) {
          expect(result.redirect === null || result.redirect.includes("/sign-in"), `${who} replay of ${action} redirected to ${result.redirect}`);
        }
      }

      const fromStaff = await replay(page.context(), classTypeAction);
      evidence.note("staff replay of Add class type", fromStaff);
      const stored = evidence.readData("class_types");
      expect(stored.length === 1 && stored[0].name === "Replay Yoga", `the staff replay of Add class type stored ${JSON.stringify(stored)}: the replay itself doesn't work, so the refusals above prove nothing`);
      await evidence.step("replays-refused-except-staff");

      await signedOutPage.goto(`${baseUrl}/portal`);
      const portalSignIn = signedOutPage.getByRole("form", { name: "Sign in" });
      await portalSignIn.getByLabel("Email").fill(STAFF.email);
      await portalSignIn.getByLabel("Password").fill(STAFF.password);
      await portalSignIn.getByRole("button", { name: "Sign in" }).click();
      await portalSignIn.getByRole("alert").filter({ hasText: "That email and password don't match an account." }).waitFor();
      expect(!(await signedOut.cookies()).some((cookie) => cookie.name === MEMBER_COOKIE), "a staff account signing in to the member portal got a member session cookie");
      await signedOutPage.goto(`${baseUrl}/sign-in`);
      const staffSignIn = signedOutPage.getByRole("form", { name: "Staff sign in" });
      await staffSignIn.getByLabel("Email").fill(member.email);
      await staffSignIn.getByLabel("Password").fill(PASSWORD);
      await staffSignIn.getByRole("button", { name: "Sign in" }).click();
      await staffSignIn.getByRole("alert").filter({ hasText: "That email and password don't match a staff account." }).waitFor();
      expect(!(await signedOut.cookies()).some((cookie) => cookie.name === STAFF_COOKIE), "a member signing in to the staff portal got a staff session cookie");
      evidence.note("staff refused at member sign-in, member refused at staff sign-in", true);
    } finally {
      await signedOut.close();
      await memberContext.close();
    }
  },
};
