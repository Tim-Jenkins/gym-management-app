import { daysFromNow, expectServerInStudioTimeZone, studioDate, wallClock } from "./lib/studio-clock.mjs";
import { addMember } from "./lib/members.mjs";
import { signInAsStaff, signInAsStaffWith, STAFF } from "./lib/staff.mjs";
import { waitForHydration, whilePosting, withoutScripts, withScriptsHeld } from "./lib/before-scripts.mjs";

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

function formatDate(isoDate) {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${isoDate}T00:00:00.000Z`));
}

async function text(page, testId) {
  return (await page.getByTestId(testId).textContent())?.trim();
}

async function expectAlert(scope, message) {
  await scope.getByRole("alert").filter({ hasText: message }).waitFor({ timeout: 10_000 }).catch(async () => {
    const shown = await scope.getByRole("alert").allTextContents();
    throw new Error(`expected alert ${JSON.stringify(message)}, got ${JSON.stringify(shown)}`);
  });
}

async function expectStatus(scope, message) {
  await scope.getByRole("status").filter({ hasText: message }).waitFor({ timeout: 10_000 }).catch(async () => {
    const shown = await scope.getByRole("status").allTextContents();
    throw new Error(`expected status ${JSON.stringify(message)}, got ${JSON.stringify(shown)}`);
  });
}

async function expectText(page, testId, expected) {
  await page.getByTestId(testId).filter({ hasText: new RegExp(`^${expected}$`) }).waitFor({ timeout: 10_000 }).catch(async () => {
    throw new Error(`expected ${testId} ${JSON.stringify(expected)}, page shows ${JSON.stringify(await text(page, testId))}`);
  });
}

async function addClassType(page, baseUrl) {
  await page.goto(`${baseUrl}/class-types`);
  const form = page.getByRole("form", { name: "Add class type" });
  await form.getByLabel("Name").fill("Spin");
  await form.getByLabel("Default duration (minutes)").fill("45");
  await form.getByLabel("Default capacity").fill("20");
  await form.getByRole("button", { name: "Add class type" }).click();
  await form.getByRole("status").filter({ hasText: "Added Spin." }).waitFor();
}

async function sellPack(page, baseUrl, member, credits) {
  await page.goto(`${baseUrl}/members/${member.id}`);
  const sell = page.getByRole("form", { name: "Sell class pack" });
  await sell.getByLabel("Credits").fill(String(credits));
  await sell.getByRole("button", { name: "Sell class pack" }).click();
  await sell.getByRole("status").filter({ hasText: "Sold a pack of" }).waitFor();
}

async function scheduleSession(page, baseUrl, evidence, { startsAt, coach, capacity }) {
  await page.goto(`${baseUrl}/sessions`);
  const form = page.getByRole("form", { name: "Schedule session" });
  await form.getByLabel("Class type").selectOption({ label: "Spin" });
  await form.getByLabel("Starts at").fill(wallClock(startsAt));
  await form.getByLabel("Coach").fill(coach);
  await form.getByLabel("Capacity").fill(String(capacity));
  await form.getByRole("button", { name: "Schedule session" }).click();
  await form.getByRole("status").filter({ hasText: "Scheduled Spin" }).waitFor();
  const session = evidence.readData("sessions").find((s) => s.coach === coach);
  expect(session !== undefined, `session with coach ${coach} was not stored`);
  return { ...session, date: studioDate(new Date(session.startsAt)) };
}

async function openSession(page, baseUrl, session) {
  await page.goto(`${baseUrl}/sessions/${session.id}`);
  await page.getByRole("heading", { level: 2, name: "Bookings" }).waitFor();
}

async function book(page, baseUrl, session, memberName, expected) {
  await openSession(page, baseUrl, session);
  const form = page.getByRole("form", { name: "Book member" });
  await form.getByLabel("Member").selectOption({ label: memberName });
  await form.getByRole("button", { name: "Book" }).click();
  if (expected.status !== undefined) await expectStatus(form, expected.status);
  else await expectAlert(form, expected.alert);
}

async function openMember(page, baseUrl, member) {
  await page.goto(`${baseUrl}/members/${member.id}`);
  await page.getByRole("heading", { level: 2, name: "Membership" }).waitFor();
}

function storedMember(evidence, member) {
  return evidence.readData("members").find((m) => m.id === member.id);
}

function bookingStatuses(evidence, member, sessions) {
  const byId = new Map(evidence.readData("bookings").filter((b) => b.memberId === member.id).map((b) => [b.sessionId, b.status]));
  return sessions.map((session) => byId.get(session.id));
}

async function chooseLastDay(page, formName, lastDay, preview) {
  const form = page.getByRole("form", { name: formName, exact: true });
  await form.getByLabel("Last day").fill(lastDay);
  await expectText(page, "last-day-preview", preview);
  return form;
}

export default {
  description:
    "Membership changes on a member's page: start (only with no current membership, today or later), switch plan (start date and last day kept), end with a last day today or later that cancels (never late-cancels) every membership booking on a later session and promotes the waitlist, with a preview count first; credit bookings stay; the ended membership can't pay after the last day; moving the last day earlier cancels more, moving it later or removing it restores nothing; start date and last day are the studio's local dates, so sessions at 00:30 and 23:30 local fall on the right side of them.",
  covers: ["src/features/members/", "src/features/bookings/", "src/app/(staff-portal)/(signed-in)/members/[id]/"],
  async run({ page, baseUrl, databaseUrl, evidence }) {
    await signInAsStaff({ page, baseUrl, databaseUrl });
    await expectServerInStudioTimeZone(baseUrl);
    const today = studioDate(new Date());
    const yesterday = studioDate(daysFromNow(-1, 12, 0));
    await addClassType(page, baseUrl);
    const mia = await addMember(page, baseUrl, evidence, { name: "Mia Lee", email: "mia@example.com", credits: 1 });
    const pam = await addMember(page, baseUrl, evidence, { name: "Pam Roy", email: "pam@example.com", membershipStartsOn: today });
    const nell = await addMember(page, baseUrl, evidence, { name: "Nell Ward", email: "nell@example.com" });

    const s3 = await scheduleSession(page, baseUrl, evidence, { startsAt: daysFromNow(3, 12, 0), coach: "Day Three", capacity: 5 });
    const s5 = await scheduleSession(page, baseUrl, evidence, { startsAt: daysFromNow(5, 12, 0), coach: "Day Five", capacity: 5 });
    const s6 = await scheduleSession(page, baseUrl, evidence, { startsAt: daysFromNow(6, 12, 0), coach: "Day Six", capacity: 5 });
    const s7 = await scheduleSession(page, baseUrl, evidence, { startsAt: daysFromNow(7, 12, 0), coach: "Day Seven", capacity: 1 });
    const s9 = await scheduleSession(page, baseUrl, evidence, { startsAt: daysFromNow(9, 12, 0), coach: "Day Nine", capacity: 5 });
    const statuses = bookingStatuses.bind(null, evidence, mia);

    await book(page, baseUrl, s6, "Mia Lee", { status: "Booked Mia Lee using 1 credit." });

    await openMember(page, baseUrl, mia);
    expect((await text(page, "member-status")) === "No membership", "Mia should start with no membership");
    expect((await page.getByRole("form", { name: "Switch plan" }).count()) === 0, "a member with no membership is offered a plan switch");
    expect((await page.getByRole("form", { name: "End membership" }).count()) === 0, "a member with no membership is offered an end");
    const start = page.getByRole("form", { name: "Start membership" });
    await start.getByLabel("Plan").selectOption("monthly");
    await start.getByLabel("Start date").fill(yesterday);
    await start.getByRole("button", { name: "Start membership" }).click();
    await expectAlert(start, "Choose today or a later date.");
    expect(storedMember(evidence, mia).membership === null, "a membership starting yesterday was stored");
    await start.getByLabel("Start date").fill(today);
    await start.getByRole("button", { name: "Start membership" }).click();
    await expectText(page, "member-status", "Active");
    expect((await text(page, "member-membership")) === "Monthly", "Mia's page does not show the Monthly membership");
    expect(JSON.stringify(storedMember(evidence, mia).membership) === JSON.stringify({ plan: "monthly", startsOn: today, lastDay: null }), `stored membership ${JSON.stringify(storedMember(evidence, mia).membership)}`);
    expect((await page.getByRole("form", { name: "Start membership" }).count()) === 0, "a member with a membership is still offered a start");
    await evidence.step("membership-started");

    await page.getByRole("form", { name: "Switch plan" }).getByRole("button", { name: "Switch to Annual" }).click();
    await expectText(page, "member-membership", "Annual");
    expect(JSON.stringify(storedMember(evidence, mia).membership) === JSON.stringify({ plan: "annual", startsOn: today, lastDay: null }), "switching plan changed more than the plan");
    await evidence.step("plan-switched");

    for (const session of [s3, s5, s7, s9]) await book(page, baseUrl, session, "Mia Lee", { status: "Booked Mia Lee on their membership." });
    await openSession(page, baseUrl, s7);
    const wait = page.getByRole("form", { name: "Add to waitlist" });
    await wait.getByLabel("Member").selectOption({ label: "Pam Roy" });
    await wait.getByRole("button", { name: "Add to waitlist" }).click();
    await expectStatus(wait, "Added Pam Roy to the waitlist at position 1.");

    await openMember(page, baseUrl, mia);
    await chooseLastDay(page, "End membership", s9.date, "This cancels 0 bookings paid by the membership after the last day.");
    await chooseLastDay(page, "End membership", s3.date, "This cancels 3 bookings paid by the membership after the last day.");
    const end = await chooseLastDay(page, "End membership", s7.date, "This cancels 1 booking paid by the membership after the last day.");
    await evidence.step("end-preview");
    await end.getByRole("button", { name: "End membership" }).click();
    await expectStatus(page.getByRole("form", { name: "Move last day", exact: true }), `Last day set to ${formatDate(s7.date)}. Cancelled 1 booking.`);
    await expectText(page, "member-last-day", formatDate(s7.date));
    await expectText(page, "member-status", `Active until ${formatDate(s7.date)}`);
    expect(storedMember(evidence, mia).membership.lastDay === s7.date, "the last day was not stored");
    let shown = statuses([s3, s5, s6, s7, s9]);
    expect(JSON.stringify(shown) === JSON.stringify(["booked", "booked", "booked", "booked", "cancelled"]), `after ending, Mia's bookings are ${JSON.stringify(shown)}`);
    await evidence.step("membership-ended");

    await page.getByRole("form", { name: "Switch plan" }).getByRole("button", { name: "Switch to Monthly" }).click();
    await expectText(page, "member-membership", "Monthly");
    expect(storedMember(evidence, mia).membership.lastDay === s7.date, "switching plan lost the last day");

    await book(page, baseUrl, s9, "Mia Lee", { alert: "Mia Lee has no active membership and no credits left, so they can't be booked." });

    await openMember(page, baseUrl, mia);
    const earlier = await chooseLastDay(page, "Move last day", s5.date, "This cancels 1 booking paid by the membership after the last day.");
    await earlier.getByRole("button", { name: "Move last day", exact: true }).click();
    await expectStatus(earlier, `Last day set to ${formatDate(s5.date)}. Cancelled 1 booking.`);
    shown = statuses([s3, s5, s6, s7, s9]);
    expect(JSON.stringify(shown) === JSON.stringify(["booked", "booked", "booked", "cancelled", "cancelled"]), `after moving earlier, Mia's bookings are ${JSON.stringify(shown)}`);
    const s7Bookings = evidence.readData("bookings").filter((b) => b.sessionId === s7.id && b.status === "booked");
    expect(s7Bookings.length === 1 && s7Bookings[0].memberId === pam.id, `Pam was not promoted into the freed spot: ${JSON.stringify(s7Bookings)}`);
    await openSession(page, baseUrl, s7);
    await page.getByTestId("waitlist-empty").waitFor();
    await expectText(page, "booked-count", "1 of 1 booked");
    await evidence.step("moved-earlier-promotes-waitlist");

    await openMember(page, baseUrl, mia);
    const again = await chooseLastDay(page, "Move last day", s3.date, "This cancels 1 booking paid by the membership after the last day.");
    await again.getByRole("button", { name: "Move last day", exact: true }).click();
    await expectStatus(again, `Last day set to ${formatDate(s3.date)}. Cancelled 1 booking.`);
    shown = statuses([s3, s5, s6, s7, s9]);
    expect(JSON.stringify(shown) === JSON.stringify(["booked", "cancelled", "booked", "cancelled", "cancelled"]), `after moving earlier twice, Mia's bookings are ${JSON.stringify(shown)}`);
    const credit = evidence.readData("bookings").find((b) => b.sessionId === s6.id && b.memberId === mia.id);
    expect(credit.entitlement.kind === "credit" && credit.status === "booked", "the credit-paid booking was touched");
    await evidence.step("moved-earlier-twice");

    await sellPack(page, baseUrl, mia, 1);
    await book(page, baseUrl, s9, "Mia Lee", { status: "Booked Mia Lee using 1 credit." });

    await openMember(page, baseUrl, mia);
    const past = await chooseLastDay(page, "Move last day", yesterday, "This cancels 1 booking paid by the membership after the last day.");
    await past.getByRole("button", { name: "Move last day", exact: true }).click();
    await expectAlert(past, "Choose today or a later date.");
    expect(storedMember(evidence, mia).membership.lastDay === s3.date, "a last day before today was stored");

    const later = await chooseLastDay(page, "Move last day", s9.date, "This cancels 0 bookings paid by the membership after the last day.");
    await later.getByRole("button", { name: "Move last day", exact: true }).click();
    await expectStatus(later, `Last day set to ${formatDate(s9.date)}. Cancelled 0 bookings.`);
    await page.getByRole("form", { name: "Remove last day" }).getByRole("button", { name: "Remove last day" }).click();
    await page.getByTestId("member-last-day").waitFor({ state: "detached", timeout: 10_000 });
    await expectText(page, "member-status", "Active");
    expect(storedMember(evidence, mia).membership.lastDay === null, "the last day was not removed");
    const reset = page.getByRole("form", { name: "End membership", exact: true });
    const leftOver = await reset.getByLabel("Last day").inputValue();
    expect(leftOver === "", `after removing the last day the End membership form still shows ${JSON.stringify(leftOver)}`);
    expect((await page.getByTestId("last-day-preview").count()) === 0, "after removing the last day the preview is still shown");
    const leftMessages = await reset.getByRole("status").allTextContents();
    expect(leftMessages.length === 0, `after removing the last day the End membership form still says ${JSON.stringify(leftMessages)}`);
    shown = statuses([s3, s5, s6, s7]);
    expect(JSON.stringify(shown) === JSON.stringify(["booked", "cancelled", "booked", "cancelled"]), `moving later or removing restored bookings: ${JSON.stringify(shown)}`);
    const all = evidence.readData("bookings").filter((b) => b.memberId === mia.id);
    expect(!all.some((b) => b.status === "late-cancelled"), "a booking ended by the last day was Late-cancelled");
    await evidence.step("moved-later-and-removed");

    await openMember(page, baseUrl, nell);
    const nellStart = page.getByRole("form", { name: "Start membership" });
    await nellStart.getByLabel("Plan").selectOption("annual");
    await nellStart.getByLabel("Start date").fill(studioDate(daysFromNow(2, 12, 0)));
    await nellStart.getByRole("button", { name: "Start membership" }).click();
    await expectText(page, "member-membership", "Annual");
    const nellEnd = await chooseLastDay(page, "End membership", today, "This cancels 0 bookings paid by the membership after the last day.");
    await nellEnd.getByRole("button", { name: "End membership" }).click();
    await expectAlert(nellEnd, "The last day can't be before the membership starts on");
    expect(storedMember(evidence, nell).membership.lastDay === null, "a last day before the start was stored");
    await evidence.step("future-membership-rules");

    const lou = await addMember(page, baseUrl, evidence, { name: "Lou Kim", email: "lou@example.com", membershipStartsOn: studioDate(daysFromNow(2, 12, 0)) });
    const beforeStart = await scheduleSession(page, baseUrl, evidence, { startsAt: daysFromNow(1, 23, 30), coach: "Eve Of Start", capacity: 5 });
    const startMorning = await scheduleSession(page, baseUrl, evidence, { startsAt: daysFromNow(2, 0, 30), coach: "Start Morning", capacity: 5 });
    const lastNight = await scheduleSession(page, baseUrl, evidence, { startsAt: daysFromNow(4, 23, 30), coach: "Last Night", capacity: 5 });
    const nextMorning = await scheduleSession(page, baseUrl, evidence, { startsAt: daysFromNow(5, 0, 30), coach: "Next Morning", capacity: 5 });
    await book(page, baseUrl, beforeStart, "Lou Kim", { alert: "Lou Kim has no active membership and no credits left, so they can't be booked." });
    for (const session of [startMorning, lastNight, nextMorning]) await book(page, baseUrl, session, "Lou Kim", { status: "Booked Lou Kim on their membership." });
    await openMember(page, baseUrl, lou);
    const louEnd = await chooseLastDay(page, "End membership", lastNight.date, "This cancels 1 booking paid by the membership after the last day.");
    await louEnd.getByRole("button", { name: "End membership" }).click();
    await expectStatus(page.getByRole("form", { name: "Move last day", exact: true }), `Last day set to ${formatDate(lastNight.date)}. Cancelled 1 booking.`);
    const louShown = bookingStatuses(evidence, lou, [startMorning, lastNight, nextMorning]);
    expect(JSON.stringify(louShown) === JSON.stringify(["booked", "booked", "cancelled"]), `around local midnight, Lou's bookings are ${JSON.stringify(louShown)}`);
    await evidence.step("local-midnight-edges");

    await withoutScripts(page, async (noScripts) => {
      await signInAsStaffWith(noScripts, baseUrl, STAFF);
      await openMember(noScripts, baseUrl, pam);
      const pamEnd = noScripts.getByRole("form", { name: "End membership", exact: true });
      await pamEnd.getByLabel("Last day").fill(s9.date);
      await pamEnd.getByRole("button", { name: "End membership" }).click();
      await expectText(noScripts, "member-last-day", formatDate(s9.date));
      await expectStatus(noScripts.getByRole("form", { name: "Move last day", exact: true }), `Last day set to ${formatDate(s9.date)}. Cancelled 0 bookings.`);
      evidence.note("Pam's membership as staff see it after ending it with the page's scripts not run", (await noScripts.getByTestId("member-membership").innerText()).trim());
    });
    const pamLastDay = storedMember(evidence, pam).membership.lastDay;
    expect(pamLastDay === s9.date, `ending Pam's membership with the page's scripts not run stored last day ${JSON.stringify(pamLastDay)}, not ${s9.date}`);
    await evidence.step("ended-without-scripts");

    await withScriptsHeld(page, async (early, { holdScripts, releaseScripts }) => {
      await signInAsStaffWith(early, baseUrl, STAFF);
      holdScripts();
      await early.goto(`${baseUrl}/members/${pam.id}`, { waitUntil: "commit" });
      const pamMove = early.getByRole("form", { name: "Move last day", exact: true });
      const field = pamMove.getByLabel("Last day");
      await field.fill(yesterday);
      releaseScripts();
      await waitForHydration(field);
      const shownWhileSaving = await whilePosting(early, () => pamMove.getByRole("button", { name: "Move last day", exact: true }).click(), () => field.inputValue());
      expect(shownWhileSaving === yesterday, `the last day typed before the page's scripts ran changed to ${JSON.stringify(shownWhileSaving)} once React took over the form`);
      await expectAlert(pamMove, "Choose today or a later date.");
      const shownAfterRefusal = await field.inputValue();
      expect(shownAfterRefusal === yesterday, `after the refusal the last day typed before the page's scripts ran shows ${JSON.stringify(shownAfterRefusal)}, not ${yesterday}`);
      await field.fill(s7.date);
      await pamMove.getByRole("button", { name: "Move last day", exact: true }).click();
      await expectStatus(pamMove, `Last day set to ${formatDate(s7.date)}. Cancelled 0 bookings.`);
    });
    const pamMovedTo = storedMember(evidence, pam).membership.lastDay;
    expect(pamMovedTo === s7.date, `moving Pam's last day after a refusal stored ${JSON.stringify(pamMovedTo)}, not ${s7.date}`);
    await evidence.step("moved-before-scripts-ran");

    await openMember(page, baseUrl, pam);
    const refusedMove = await chooseLastDay(page, "Move last day", yesterday, "This cancels 1 booking paid by the membership after the last day.");
    await refusedMove.getByRole("button", { name: "Move last day", exact: true }).click();
    await expectAlert(refusedMove, "Choose today or a later date.");
    expect((await refusedMove.getByLabel("Last day").inputValue()) === yesterday, "after a refusal the Move last day field no longer shows the date entered");
    await page.getByRole("form", { name: "Remove last day" }).getByRole("button", { name: "Remove last day" }).click();
    await page.getByTestId("member-last-day").waitFor({ state: "detached", timeout: 10_000 });
    const emptied = page.getByRole("form", { name: "End membership", exact: true });
    const leftAfterRefusal = await emptied.getByLabel("Last day").inputValue();
    expect(leftAfterRefusal === "", `after a refusal then removing the last day the End membership form shows ${JSON.stringify(leftAfterRefusal)}`);
    const leftAlerts = await emptied.getByRole("alert").allTextContents();
    expect(leftAlerts.length === 0, `after a refusal then removing the last day the End membership form still says ${JSON.stringify(leftAlerts)}`);
    expect((await page.getByTestId("last-day-preview").count()) === 0, "after a refusal then removing the last day the preview is still shown");
    expect(storedMember(evidence, pam).membership.lastDay === null, "Pam's last day was not removed");
    await evidence.step("removed-after-refusal");
  },
};
