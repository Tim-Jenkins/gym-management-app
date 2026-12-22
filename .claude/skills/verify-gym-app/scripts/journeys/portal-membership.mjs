function expect(condition, message) {
  if (!condition) throw new Error(message);
}

const PHONE = { width: 390, height: 844 };

function pad(value) {
  return String(value).padStart(2, "0");
}

function wallClock(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function daysFromNow(days, hours, minutes) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(hours, minutes, 0, 0);
  return date;
}

function studioDate(date) {
  return wallClock(date).slice(0, 10);
}

function formatDate(isoDate) {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${isoDate}T00:00:00.000Z`));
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

async function addMember(page, baseUrl, evidence, { name, email, membershipStartsOn }) {
  await page.goto(`${baseUrl}/members`);
  const form = page.getByRole("form", { name: "Add member" });
  await form.getByLabel("Name").fill(name);
  await form.getByLabel("Email").fill(email);
  if (membershipStartsOn === undefined) {
    await form.getByLabel("Membership").selectOption("none");
  } else {
    await form.getByLabel("Membership").selectOption("monthly");
    await form.getByLabel("Start date").fill(membershipStartsOn);
  }
  await form.getByRole("button", { name: "Add member" }).click();
  await form.getByRole("status").filter({ hasText: `Added ${name}.` }).waitFor();
  const member = evidence.readData("members").find((m) => m.email === email);
  expect(member !== undefined, `${name} was not stored`);
  return member;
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

async function openStaffSession(page, baseUrl, session) {
  await page.goto(`${baseUrl}/sessions/${session.id}`);
  await page.getByRole("heading", { level: 2, name: "Bookings" }).waitFor();
}

async function staffBook(page, baseUrl, session, memberName) {
  await openStaffSession(page, baseUrl, session);
  const form = page.getByRole("form", { name: "Book member" });
  await form.getByLabel("Member").selectOption({ label: memberName });
  await form.getByRole("button", { name: "Book" }).click();
  await form.getByRole("status").filter({ hasText: `Booked ${memberName}` }).waitFor();
}

async function staffJoinWaitlist(page, baseUrl, session, memberName) {
  await openStaffSession(page, baseUrl, session);
  const form = page.getByRole("form", { name: "Add to waitlist" });
  await form.getByLabel("Member").selectOption({ label: memberName });
  await form.getByRole("button", { name: "Add to waitlist" }).click();
  await form.getByRole("status").filter({ hasText: `Added ${memberName} to the waitlist` }).waitFor({ timeout: 10_000 });
}

async function staffRows(page) {
  const rows = page.getByTestId("booking-row");
  const cells = [];
  for (let index = 0; index < (await rows.count()); index += 1) cells.push((await rows.nth(index).locator("td").allTextContents()).slice(0, 3));
  return cells;
}

async function signIn(page, baseUrl, name) {
  await page.goto(`${baseUrl}/portal`);
  await page.getByRole("form", { name: "Who are you?" }).getByRole("button", { name }).click();
  await page.waitForURL(`${baseUrl}/portal/home`);
  await page.getByText(`Signed in as ${name}`).waitFor();
}

async function openMembership(page, baseUrl) {
  await page.goto(`${baseUrl}/portal/membership`);
  await page.getByRole("heading", { level: 1, name: "Membership" }).waitFor();
}

async function textOf(scope, testId) {
  return (await scope.getByTestId(testId).textContent())?.trim();
}

async function expectText(page, testId, expected) {
  await page.getByTestId(testId).filter({ hasText: new RegExp(`^${expected}$`) }).waitFor({ timeout: 10_000 }).catch(async () => {
    throw new Error(`expected ${testId} ${JSON.stringify(expected)}, page shows ${JSON.stringify(await textOf(page, testId))}`);
  });
}

async function expectAlert(scope, text) {
  await scope.getByRole("alert").filter({ hasText: text }).waitFor({ timeout: 10_000 }).catch(async () => {
    throw new Error(`expected alert ${JSON.stringify(text)}, got ${JSON.stringify(await scope.getByRole("alert").allTextContents())}`);
  });
}

async function expectStatus(scope, text) {
  await scope.getByRole("status").filter({ hasText: text }).waitFor({ timeout: 10_000 }).catch(async () => {
    throw new Error(`expected status ${JSON.stringify(text)}, got ${JSON.stringify(await scope.getByRole("status").allTextContents())}`);
  });
}

async function expectPhoneLayout(page, where) {
  const { scrollWidth, innerWidth } = await page.evaluate("({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth })");
  expect(scrollWidth <= innerWidth, `${where} scrolls sideways on a phone: ${scrollWidth}px wide in a ${innerWidth}px viewport`);
  expect((await page.getByRole("navigation", { name: "Main" }).count()) === 0, `${where} shows the staff portal's Main nav`);
  const buttons = page.getByRole("main").getByRole("button");
  for (let index = 0; index < (await buttons.count()); index += 1) {
    const height = (await buttons.nth(index).boundingBox())?.height ?? 0;
    expect(height >= 44, `${where}: button ${JSON.stringify(await buttons.nth(index).textContent())} is ${height}px tall; phone tap targets need at least 44px`);
  }
}

async function expectNoOtherNames(page, others, where) {
  const text = await page.evaluate("document.body.innerText");
  for (const name of others) expect(!text.includes(name), `${where} shows another member's name: ${name}`);
}

async function addHidden(form, name, value) {
  await form.evaluate(
    (element, [field, extra]) => {
      const input = element.ownerDocument.createElement("input");
      input.type = "hidden";
      input.name = field;
      input.value = extra;
      element.appendChild(input);
    },
    [name, value],
  );
}

function lastDayForm(page) {
  return page.getByRole("form", { name: /^(End membership|Move last day)$/ });
}

async function previewLastDay(page, lastDay) {
  const form = lastDayForm(page);
  await form.getByLabel("Last day").fill(lastDay);
  await form.getByRole("button", { name: /^(End membership|Move last day)$/ }).click();
  return form;
}

function storedMember(evidence, member) {
  return evidence.readData("members").find((m) => m.id === member.id);
}

function statusesOf(evidence, member, sessions) {
  const bySession = new Map(evidence.readData("bookings").filter((b) => b.memberId === member.id).map((b) => [b.sessionId, b.status]));
  return sessions.map((session) => bySession.get(session.id));
}

function expectStatuses(evidence, member, sessions, expected, when) {
  const shown = statusesOf(evidence, member, sessions);
  expect(JSON.stringify(shown) === JSON.stringify(expected), `${when}, ${member.name}'s bookings are ${JSON.stringify(shown)}, expected ${JSON.stringify(expected)}`);
}

function packsOf(evidence, member) {
  return evidence.readData("class-packs").filter((p) => p.memberId === member.id);
}

export default {
  description:
    "Member portal 'Membership' at phone size: shows the member's plan, start date and last day, and each class pack's credits left. The member switches plan, ends the membership (the server previews 'This cancels N bookings after <date>' and changes nothing until they confirm; the confirmed result gives the real count), moves the last day earlier (cancelling more and promoting the waitlist, as staff see) or later, removes it, starts a membership, and buys a class pack of 1 to 50 credits, all with the staff rules and only for the signed-in member.",
  covers: ["src/features/member-portal/", "src/app/(member-portal)/", "src/features/bookings/", "src/features/members/", "src/features/class-packs/"],
  async run({ page, baseUrl, evidence }) {
    const today = studioDate(new Date());
    const yesterday = studioDate(daysFromNow(-1, 12, 0));
    const inTwoDays = studioDate(daysFromNow(2, 12, 0));
    await addClassType(page, baseUrl);
    const ada = await addMember(page, baseUrl, evidence, { name: "Ada Lovelace", email: "ada@example.com", membershipStartsOn: today });
    await addMember(page, baseUrl, evidence, { name: "Pam Roy", email: "pam@example.com", membershipStartsOn: today });
    const tom = await addMember(page, baseUrl, evidence, { name: "Tom Kerr", email: "tom@example.com" });
    const everyone = ["Ada Lovelace", "Pam Roy", "Tom Kerr"];
    const othersThan = (name) => everyone.filter((other) => other !== name);

    const d3 = await scheduleSession(page, baseUrl, evidence, { startsAt: daysFromNow(3, 12, 0), coach: "Day Three", capacity: 5 });
    const d5 = await scheduleSession(page, baseUrl, evidence, { startsAt: daysFromNow(5, 12, 0), coach: "Day Five", capacity: 1 });
    const d7 = await scheduleSession(page, baseUrl, evidence, { startsAt: daysFromNow(7, 12, 0), coach: "Day Seven", capacity: 5 });
    const d9 = await scheduleSession(page, baseUrl, evidence, { startsAt: daysFromNow(9, 12, 0), coach: "Day Nine", capacity: 5 });
    for (const session of [d3, d5, d7]) await staffBook(page, baseUrl, session, "Ada Lovelace");
    await staffJoinWaitlist(page, baseUrl, d5, "Pam Roy");
    const sessions = [d3, d5, d7, d9];

    const staff = await page.context().newPage();
    await page.setViewportSize(PHONE);
    await signIn(page, baseUrl, "Ada Lovelace");
    await page.getByRole("navigation", { name: "Portal" }).getByRole("link", { name: "Membership" }).click();
    await page.waitForURL(`${baseUrl}/portal/membership`);
    await page.getByRole("heading", { level: 1, name: "Membership" }).waitFor();
    await expectText(page, "portal-membership-plan", "Monthly");
    await expectText(page, "portal-membership-start", formatDate(today));
    expect((await page.getByTestId("portal-membership-last-day").count()) === 0, "Ada has no last day but the page shows one");
    expect((await page.getByTestId("portal-class-packs-empty").count()) === 1, "Ada has no class packs but the page does not say so");
    expect((await page.getByRole("form", { name: "Start membership" }).count()) === 0, "a member with a membership is offered a start");
    await expectPhoneLayout(page, "membership page");
    await expectNoOtherNames(page, othersThan("Ada Lovelace"), "Ada's membership page");
    await evidence.step("shows-membership");

    await page.getByRole("form", { name: "Switch plan" }).getByRole("button", { name: "Switch to Annual" }).click();
    await expectText(page, "portal-membership-plan", "Annual");
    await expectStatus(page.getByRole("form", { name: "Switch plan" }), "Switched to the Annual plan.");
    expect(JSON.stringify(storedMember(evidence, ada).membership) === JSON.stringify({ plan: "annual", startsOn: today, lastDay: null }), `switching plan stored ${JSON.stringify(storedMember(evidence, ada).membership)}`);
    await evidence.step("switches-plan");

    let form = await previewLastDay(page, d3.date);
    await expectAlert(form, `This cancels 2 bookings after ${formatDate(d3.date)}.`);
    expect(storedMember(evidence, ada).membership.lastDay === null, "the last day was stored before the member confirmed");
    expectStatuses(evidence, ada, [d3, d5, d7], ["booked", "booked", "booked"], "before confirming");
    await expectPhoneLayout(page, "end confirmation");
    await evidence.step("end-asks-to-confirm");
    await form.getByRole("link", { name: "Don't change" }).click();
    await page.getByRole("heading", { level: 1, name: "Membership" }).waitFor();
    expect((await lastDayForm(page).getByRole("alert").count()) === 0, "after Don't change the confirmation is still shown");
    expect(storedMember(evidence, ada).membership.lastDay === null, "Don't change stored a last day");

    form = await previewLastDay(page, d5.date);
    await expectAlert(form, `This cancels 1 booking after ${formatDate(d5.date)}.`);
    await staffBook(staff, baseUrl, d9, "Ada Lovelace");
    await form.getByRole("button", { name: "Yes, end membership" }).click();
    await expectStatus(lastDayForm(page), `Your last day is ${formatDate(d5.date)}. Cancelled 2 bookings.`);
    await expectText(page, "portal-membership-last-day", formatDate(d5.date));
    expect(storedMember(evidence, ada).membership.lastDay === d5.date, "the confirmed last day was not stored");
    expectStatuses(evidence, ada, sessions, ["booked", "booked", "cancelled", "cancelled"], "after ending on day 5");
    await evidence.step("ended-real-count-after-a-new-booking");

    form = await previewLastDay(page, d3.date);
    await expectAlert(form, `This cancels 1 booking after ${formatDate(d3.date)}.`);
    await form.getByRole("button", { name: "Yes, move last day" }).click();
    await expectStatus(lastDayForm(page), `Your last day is ${formatDate(d3.date)}. Cancelled 1 booking.`);
    await expectText(page, "portal-membership-last-day", formatDate(d3.date));
    expectStatuses(evidence, ada, sessions, ["booked", "cancelled", "cancelled", "cancelled"], "after moving the last day to day 3");
    expect(!evidence.readData("bookings").some((b) => b.status === "late-cancelled"), "a booking ended by the last day was Late-cancelled");
    await evidence.step("moved-earlier");

    await openStaffSession(staff, baseUrl, d5);
    const d5Rows = await staffRows(staff);
    evidence.note("staff session page for day 5 after Ada moved her last day in the portal", d5Rows);
    expect(
      JSON.stringify(d5Rows) === JSON.stringify([["Ada Lovelace", "Membership", "Cancelled"], ["Pam Roy", "Membership", "Booked"]]),
      `staff see ${JSON.stringify(d5Rows)} on day 5; expected Ada Cancelled and Pam promoted`,
    );
    await staff.getByTestId("waitlist-empty").waitFor();
    for (const session of [d7, d9]) {
      await openStaffSession(staff, baseUrl, session);
      const rows = await staffRows(staff);
      expect(JSON.stringify(rows) === JSON.stringify([["Ada Lovelace", "Membership", "Cancelled"]]), `staff see ${JSON.stringify(rows)} on ${session.coach}`);
    }
    await staff.goto(`${baseUrl}/members/${ada.id}`);
    await expectText(staff, "member-last-day", formatDate(d3.date));
    await expectText(staff, "member-status", `Active until ${formatDate(d3.date)}`);
    await expectText(staff, "member-membership", "Annual");
    await evidence.step("staff-see-cancellations-and-promotion");

    form = await previewLastDay(page, yesterday);
    await expectAlert(form, "Choose today or a later date.");
    await form.getByLabel("Last day").fill("");
    await form.getByRole("button", { name: "Move last day", exact: true }).click();
    await expectAlert(form, "Choose a last day.");
    await form.getByLabel("Last day").evaluate((input) => {
      input.type = "text";
      input.value = "2030-02-30";
    });
    await form.getByRole("button", { name: "Move last day", exact: true }).click();
    await expectAlert(form, "2030-02-30 isn't a real date. Choose another.");
    expect(storedMember(evidence, ada).membership.lastDay === d3.date, "a refused last day changed the stored one");
    await evidence.step("last-day-refusals");

    await openMembership(page, baseUrl);
    form = await previewLastDay(page, d9.date);
    await expectAlert(form, `This cancels 0 bookings after ${formatDate(d9.date)}.`);
    await form.getByRole("button", { name: "Yes, move last day" }).click();
    await expectStatus(lastDayForm(page), `Your last day is ${formatDate(d9.date)}. Cancelled 0 bookings.`);
    expectStatuses(evidence, ada, sessions, ["booked", "cancelled", "cancelled", "cancelled"], "after moving the last day later");
    form = await previewLastDay(page, yesterday);
    await expectAlert(form, "Choose today or a later date.");
    await form.getByRole("button", { name: "Remove last day" }).click();
    await page.getByTestId("portal-membership-last-day").waitFor({ state: "detached", timeout: 10_000 });
    const ending = page.getByRole("form", { name: "End membership", exact: true });
    await expectStatus(ending, "Last day removed. Your membership has no end.");
    const lingering = await page.getByRole("main").getByRole("alert").allTextContents();
    expect(lingering.length === 0, `after removing the last day the page still shows ${JSON.stringify(lingering)}`);
    expect((await ending.getByLabel("Last day").inputValue()) === "", "after removing the last day the field still shows a date");
    expect(storedMember(evidence, ada).membership.lastDay === null, "the last day was not removed");
    expectStatuses(evidence, ada, sessions, ["booked", "cancelled", "cancelled", "cancelled"], "after removing the last day");
    await evidence.step("moved-later-and-removed");

    const buy = page.getByRole("form", { name: "Buy class pack" });
    for (const credits of ["0", "51", "2.5"]) {
      await buy.getByLabel("Credits").fill(credits);
      await buy.getByRole("button", { name: "Buy class pack" }).click();
      await expectAlert(buy, "Enter the number of credits as a whole number from 1 to 50");
      await page.waitForFunction(`document.querySelector('form[aria-label="Buy class pack"] input[name="credits"]')?.value === ""`, undefined, { timeout: 10_000 });
    }
    expect(packsOf(evidence, ada).length === 0, "a refused pack was stored");
    await buy.getByLabel("Credits").fill("5");
    await addHidden(buy, "memberId", tom.id);
    await buy.getByRole("button", { name: "Buy class pack" }).click();
    await expectStatus(buy, "You bought a pack of 5 credits.");
    await expectText(page, "portal-class-pack-left", "5 of 5 credits left");
    const bought = (await page.getByTestId("portal-class-pack").textContent())?.trim();
    expect(bought?.endsWith(`Bought ${formatDate(studioDate(new Date()))}`), `a pack bought today shows ${JSON.stringify(bought)}`);
    const adaPacks = packsOf(evidence, ada);
    expect(adaPacks.length === 1 && adaPacks[0].credits === 5 && adaPacks[0].creditsUsed === 0, `Ada's packs are ${JSON.stringify(adaPacks)}`);
    expect(packsOf(evidence, tom).length === 0, "a member id slipped into the form bought a pack for another member");
    await staff.goto(`${baseUrl}/members/${ada.id}`);
    await expectText(staff, "credit-balance", "5 credits");
    await expectPhoneLayout(page, "membership page with a pack");
    await evidence.step("buys-class-pack");

    await signIn(page, baseUrl, "Tom Kerr");
    await openMembership(page, baseUrl);
    await expectText(page, "portal-membership-none", "No membership");
    expect((await page.getByRole("form", { name: "Switch plan" }).count()) === 0, "a member with no membership is offered a plan switch");
    expect((await lastDayForm(page).count()) === 0, "a member with no membership is offered an end");
    const staleTab = await page.context().newPage();
    await staleTab.setViewportSize(PHONE);
    await openMembership(staleTab, baseUrl);
    const start = page.getByRole("form", { name: "Start membership" });
    await start.getByLabel("Plan").selectOption("annual");
    await start.getByLabel("Start date").fill(yesterday);
    await start.getByRole("button", { name: "Start membership" }).click();
    await expectAlert(start, "Choose today or a later date.");
    await start.getByLabel("Start date").evaluate((input) => {
      input.type = "text";
      input.value = "2030-02-30";
    });
    await start.getByRole("button", { name: "Start membership" }).click();
    await expectAlert(start, "2030-02-30 isn't a real date. Choose another.");
    expect(storedMember(evidence, tom).membership === null, "a refused start was stored");
    await openMembership(page, baseUrl);
    await page.getByRole("form", { name: "Start membership" }).getByLabel("Plan").selectOption("annual");
    await page.getByRole("form", { name: "Start membership" }).getByLabel("Start date").fill(inTwoDays);
    await page.getByRole("form", { name: "Start membership" }).getByRole("button", { name: "Start membership" }).click();
    await expectText(page, "portal-membership-plan", "Annual");
    await expectText(page, "portal-membership-start", formatDate(inTwoDays));
    expect(JSON.stringify(storedMember(evidence, tom).membership) === JSON.stringify({ plan: "annual", startsOn: inTwoDays, lastDay: null }), `Tom's stored membership is ${JSON.stringify(storedMember(evidence, tom).membership)}`);
    await expectNoOtherNames(page, othersThan("Tom Kerr"), "Tom's membership page");
    await evidence.step("starts-membership");

    const staleStart = staleTab.getByRole("form", { name: "Start membership" });
    await staleStart.getByRole("button", { name: "Start membership" }).click();
    await expectAlert(staleStart, "You already have a membership. Switch its plan or end it instead.");
    await staleTab.close();
    form = await previewLastDay(page, today);
    await expectAlert(form, `The last day can't be before your membership starts on ${formatDate(inTwoDays)}.`);
    expect(storedMember(evidence, tom).membership.lastDay === null, "a last day before the start was stored");
    expect(storedMember(evidence, ada).membership.lastDay === null, "Tom's changes reached Ada's membership");
    await expectPhoneLayout(page, "Tom's membership page");
    await evidence.step("start-refusals");
    await staff.close();
  },
};
