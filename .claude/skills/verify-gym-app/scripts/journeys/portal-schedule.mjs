function expect(condition, message) {
  if (!condition) throw new Error(message);
}

const PHONE = { width: 390, height: 844 };
const LONG_COACH = `Lou${"w".repeat(57)}`;

function pad(value) {
  return String(value).padStart(2, "0");
}

function wallClock(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function utcDate(date) {
  return date.toISOString().slice(0, 10);
}

function daysFromNow(days, hours, minutes) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(hours, minutes, 0, 0);
  return date;
}

function nextMinuteAtLeast(secondsAhead) {
  const date = new Date(Date.now() + secondsAhead * 1000);
  date.setSeconds(0, 0);
  date.setMinutes(date.getMinutes() + 1);
  return date;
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

async function addMember(page, baseUrl, evidence, { name, email, membershipStartsOn, credits }) {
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
  if (credits !== undefined) {
    await page.goto(`${baseUrl}/members/${member.id}`);
    const sell = page.getByRole("form", { name: "Sell class pack" });
    await sell.getByLabel("Credits").fill(String(credits));
    await sell.getByRole("button", { name: "Sell class pack" }).click();
    await sell.getByRole("status").filter({ hasText: "Sold a pack of" }).waitFor();
  }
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
  return session;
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

async function staffCancelBooking(page, baseUrl, session, memberName) {
  await openStaffSession(page, baseUrl, session);
  const row = page.getByTestId("booking-row").filter({ hasText: memberName });
  await row.getByRole("button", { name: "Cancel booking" }).click();
  await row.getByTestId("booking-status").filter({ hasText: /^Cancelled$/ }).waitFor({ timeout: 10_000 });
}

async function staffCancelSession(page, baseUrl, session) {
  await openStaffSession(page, baseUrl, session);
  await page.getByRole("form", { name: "Cancel session" }).getByRole("button", { name: "Cancel session" }).click();
  await page.getByTestId("booking-closed").filter({ hasText: "This session is cancelled" }).waitFor();
}

async function staffRows(page) {
  const rows = page.getByTestId("booking-row");
  const cells = [];
  for (let index = 0; index < (await rows.count()); index += 1) cells.push((await rows.nth(index).locator("td").allTextContents()).slice(0, 3));
  return cells;
}

async function staffWaitlist(page) {
  if ((await page.getByTestId("waitlist-empty").count()) > 0) return [];
  return (await page.getByTestId("waitlist-entry").allTextContents()).map((text) => text.trim());
}

async function signIn(page, baseUrl, name) {
  await page.goto(`${baseUrl}/portal`);
  await page.getByRole("form", { name: "Who are you?" }).getByRole("button", { name }).click();
  await page.waitForURL(`${baseUrl}/portal/home`);
  await page.getByText(`Signed in as ${name}`).waitFor();
}

async function openSchedule(page, baseUrl) {
  await page.goto(`${baseUrl}/portal/schedule`);
  await page.getByRole("heading", { level: 1, name: "Schedule" }).waitFor();
}

function card(page, coach) {
  return page.getByTestId("schedule-session").filter({ hasText: `Coach: ${coach}` });
}

async function expectCard(page, coach, { availability, yourPlace, offer }) {
  const shown = card(page, coach);
  await shown.getByTestId("schedule-availability").filter({ hasText: new RegExp(`^${availability}$`) }).waitFor({ timeout: 10_000 }).catch(async () => {
    throw new Error(`${coach}'s session shows ${JSON.stringify(await shown.getByTestId("schedule-availability").textContent())}, expected ${JSON.stringify(availability)}`);
  });
  const place = (await shown.getByTestId("schedule-your-place").count()) === 0 ? undefined : (await shown.getByTestId("schedule-your-place").textContent())?.trim();
  expect(place === yourPlace, `${coach}'s session says ${JSON.stringify(place)} about the member's place, expected ${JSON.stringify(yourPlace)}`);
  const buttons = (await shown.getByRole("button").allTextContents()).map((text) => text.trim());
  expect(JSON.stringify(buttons) === JSON.stringify(offer === undefined ? [] : [offer]), `${coach}'s session offers ${JSON.stringify(buttons)}, expected ${JSON.stringify(offer)}`);
}

async function choose(page, coach, button) {
  await card(page, coach).getByRole("button", { name: button }).click();
}

async function expectMessage(page, coach, role, text) {
  const shown = card(page, coach);
  await shown.getByRole(role).filter({ hasText: text }).waitFor({ timeout: 10_000 }).catch(async () => {
    throw new Error(`expected ${role} ${JSON.stringify(text)} on ${coach}'s session, got ${JSON.stringify(await shown.getByRole(role).allTextContents())}`);
  });
}

async function expectPhoneLayout(page, where) {
  const { scrollWidth, innerWidth } = await page.evaluate("({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth })");
  expect(scrollWidth <= innerWidth, `${where} scrolls sideways on a phone: ${scrollWidth}px wide in a ${innerWidth}px viewport`);
  expect((await page.getByRole("navigation", { name: "Main" }).count()) === 0, `${where} shows the staff portal's Main nav`);
}

async function expectNoOtherNames(page, others, where) {
  const text = await page.evaluate("document.body.innerText");
  for (const name of others) expect(!text.includes(name), `${where} shows another member's name: ${name}`);
}

function stored(evidence, collection, session) {
  return evidence.readData(collection).filter((row) => row.sessionId === session.id);
}

export default {
  description:
    "Member portal schedule at phone size: upcoming sessions with class type, time, coach and spots left or 'Full, N waiting', never another member's name; book and join a waitlist for the signed-in member only (a tampered member id is ignored) under the staff rules and refusals (cancelled, started, already booked, full, no entitlement, already waiting, not full), membership before credit; bookings show up across both portals.",
  covers: ["src/features/member-portal/", "src/app/(member-portal)/", "src/features/bookings/"],
  async run({ page, baseUrl, evidence }) {
    const today = new Date().toISOString().slice(0, 10);
    await addClassType(page, baseUrl);
    const ada = await addMember(page, baseUrl, evidence, { name: "Ada Lovelace", email: "ada@example.com", membershipStartsOn: today });
    const grace = await addMember(page, baseUrl, evidence, { name: "Grace Hopper", email: "grace@example.com", credits: 3 });
    const nell = await addMember(page, baseUrl, evidence, { name: "Nell Ward", email: "nell@example.com" });
    await addMember(page, baseUrl, evidence, { name: "Bob Stone", email: "bob@example.com", membershipStartsOn: today });
    const lee = await addMember(page, baseUrl, evidence, { name: "Lee Park", email: "lee@example.com", membershipStartsOn: today, credits: 1 });
    const everyone = ["Ada Lovelace", "Grace Hopper", "Nell Ward", "Bob Stone", "Lee Park"];
    const othersThan = (name) => everyone.filter((other) => other !== name);

    const kim = await scheduleSession(page, baseUrl, evidence, { startsAt: daysFromNow(2, 10, 0), coach: "Kim", capacity: 2 });
    const lou = await scheduleSession(page, baseUrl, evidence, { startsAt: daysFromNow(3, 10, 0), coach: LONG_COACH, capacity: 1 });
    const ivy = await scheduleSession(page, baseUrl, evidence, { startsAt: daysFromNow(4, 10, 0), coach: "Ivy", capacity: 5 });
    const joy = await scheduleSession(page, baseUrl, evidence, { startsAt: daysFromNow(5, 10, 0), coach: "Joy", capacity: 1 });
    const max = await scheduleSession(page, baseUrl, evidence, { startsAt: daysFromNow(6, 10, 0), coach: "Max", capacity: 5 });
    const rae = await scheduleSession(page, baseUrl, evidence, { startsAt: daysFromNow(7, 10, 0), coach: "Rae", capacity: 1 });
    const tom = await scheduleSession(page, baseUrl, evidence, { startsAt: daysFromNow(8, 10, 0), coach: "Tom", capacity: 5 });
    const uma = await scheduleSession(page, baseUrl, evidence, { startsAt: daysFromNow(9, 10, 0), coach: "Uma", capacity: 5 });
    await staffBook(page, baseUrl, lou, "Bob Stone");
    await staffBook(page, baseUrl, rae, "Bob Stone");

    const staff = await page.context().newPage();
    await page.setViewportSize(PHONE);
    await signIn(page, baseUrl, "Ada Lovelace");
    const soon = await scheduleSession(staff, baseUrl, evidence, { startsAt: nextMinuteAtLeast(50), coach: "Sam", capacity: 5 });
    const soonTab = await page.context().newPage();
    await soonTab.setViewportSize(PHONE);
    await openSchedule(soonTab, baseUrl);
    await expectCard(soonTab, "Sam", { availability: "5 spots left", yourPlace: undefined, offer: "Book" });

    await page.getByRole("navigation", { name: "Portal" }).getByRole("link", { name: "Schedule" }).click();
    await page.waitForURL(`${baseUrl}/portal/schedule`);
    await page.getByRole("heading", { level: 1, name: "Schedule" }).waitFor();
    const coaches = (await page.getByTestId("schedule-session").allInnerTexts()).map((text) => /Coach: (\w+)/.exec(text)?.[1]);
    expect(JSON.stringify(coaches) === JSON.stringify(["Sam", "Kim", LONG_COACH, "Ivy", "Joy", "Max", "Rae", "Tom", "Uma"]), `schedule lists coaches ${JSON.stringify(coaches)} out of start order`);
    const kimText = await card(page, "Kim").textContent();
    expect(kimText.includes("Spin") && kimText.includes(":00"), `Kim's session does not show its class type and time: ${JSON.stringify(kimText)}`);
    await expectCard(page, "Kim", { availability: "2 spots left", yourPlace: undefined, offer: "Book" });
    await expectCard(page, LONG_COACH, { availability: "Full, 0 waiting", yourPlace: undefined, offer: "Join waitlist" });
    const tapHeight = (await card(page, "Kim").getByRole("button", { name: "Book" }).boundingBox())?.height ?? 0;
    expect(tapHeight >= 44, `the Book button is ${tapHeight}px tall; phone tap targets need at least 44px`);
    await expectPhoneLayout(page, "schedule");
    await expectNoOtherNames(page, othersThan("Ada Lovelace"), "Ada's schedule");
    await evidence.step("schedule-lists-upcoming-sessions");

    const staleTab = await page.context().newPage();
    await staleTab.setViewportSize(PHONE);
    await openSchedule(staleTab, baseUrl);
    await choose(page, "Kim", "Book");
    await expectMessage(page, "Kim", "status", "You're booked in on your membership.");
    await expectCard(page, "Kim", { availability: "1 spot left", yourPlace: "You're booked", offer: undefined });
    const adaOnKim = stored(evidence, "bookings", kim).filter((b) => b.memberId === ada.id);
    expect(adaOnKim.length === 1 && adaOnKim[0].entitlement.kind === "membership" && adaOnKim[0].status === "booked", `Ada's stored bookings on Kim's session: ${JSON.stringify(adaOnKim)}`);
    await evidence.step("member-books-on-membership");
    await choose(staleTab, "Kim", "Book");
    await expectMessage(staleTab, "Kim", "alert", "You're already booked into this session.");
    expect(stored(evidence, "bookings", kim).length === 1, "booking twice from a stale tab stored a second booking");
    await evidence.step("refused-already-booked");
    await staleTab.close();

    await staffCancelSession(staff, baseUrl, max);
    await choose(page, "Max", "Book");
    await expectMessage(page, "Max", "alert", "This session has been cancelled, so it can't be booked.");
    await expectCard(page, "Max", { availability: "Cancelled", yourPlace: undefined, offer: undefined });
    expect(stored(evidence, "bookings", max).length === 0, "a refused booking on a cancelled session was stored");
    await evidence.step("refused-session-cancelled");

    await openStaffSession(staff, baseUrl, kim);
    const kimRowsAfterAda = await staffRows(staff);
    expect(JSON.stringify(kimRowsAfterAda) === JSON.stringify([["Ada Lovelace", "Membership", "Booked"]]), `staff portal shows ${JSON.stringify(kimRowsAfterAda)} for Kim's session`);
    evidence.note("staff portal bookings on Kim's session after Ada booked in the portal", kimRowsAfterAda);

    await signIn(page, baseUrl, "Grace Hopper");
    await openSchedule(page, baseUrl);
    await expectCard(page, "Kim", { availability: "1 spot left", yourPlace: undefined, offer: "Book" });
    await card(page, "Kim").locator("form").evaluate((form, memberId) => {
      for (const name of ["memberId", "member"]) {
        const input = form.ownerDocument.createElement("input");
        input.type = "hidden";
        input.name = name;
        input.value = memberId;
        form.appendChild(input);
      }
    }, nell.id);
    await choose(page, "Kim", "Book");
    await expectMessage(page, "Kim", "status", "You're booked in, using 1 credit.");
    await expectCard(page, "Kim", { availability: "Full, 0 waiting", yourPlace: "You're booked", offer: undefined });
    const kimBookings = stored(evidence, "bookings", kim);
    evidence.note("Kim's session bookings after Grace booked with Nell's id slipped into the form", kimBookings);
    expect(!kimBookings.some((b) => b.memberId === nell.id), "a member id sent from the client booked a different member");
    expect(kimBookings.some((b) => b.memberId === grace.id && b.entitlement.kind === "credit"), "Grace was not booked on a credit");
    await expectNoOtherNames(page, othersThan("Grace Hopper"), "Grace's schedule");
    await evidence.step("books-signed-in-member-only-with-credit");

    await staffBook(staff, baseUrl, ivy, "Grace Hopper");
    await openSchedule(page, baseUrl);
    await expectCard(page, "Ivy", { availability: "4 spots left", yourPlace: "You're booked", offer: undefined });
    await evidence.step("staff-booking-shows-in-portal");

    await expectCard(page, "Joy", { availability: "1 spot left", yourPlace: undefined, offer: "Book" });
    await staffBook(staff, baseUrl, joy, "Bob Stone");
    await choose(page, "Joy", "Book");
    await expectMessage(page, "Joy", "alert", "This session is full. You can join the waitlist instead.");
    await expectCard(page, "Joy", { availability: "Full, 0 waiting", yourPlace: undefined, offer: "Join waitlist" });
    expect(!stored(evidence, "bookings", joy).some((b) => b.memberId === grace.id), "a refused booking on a full session was stored");
    await evidence.step("refused-session-full");
    const secondTab = await page.context().newPage();
    await secondTab.setViewportSize(PHONE);
    await openSchedule(secondTab, baseUrl);
    await choose(page, "Joy", "Join waitlist");
    await expectMessage(page, "Joy", "status", "You're on the waitlist at position 1.");
    await expectCard(page, "Joy", { availability: "Full, 1 waiting", yourPlace: "You're on the waitlist, position 1", offer: undefined });
    await choose(secondTab, "Joy", "Join waitlist");
    await expectMessage(secondTab, "Joy", "alert", "You're already on the waitlist.");
    expect(stored(evidence, "waitlist", joy).length === 1, `Joy's waitlist stored ${JSON.stringify(stored(evidence, "waitlist", joy))}`);
    await evidence.step("joins-waitlist-once");
    await secondTab.close();

    await openSchedule(page, baseUrl);
    await expectCard(page, "Rae", { availability: "Full, 0 waiting", yourPlace: undefined, offer: "Join waitlist" });
    await staffCancelBooking(staff, baseUrl, rae, "Bob Stone");
    await choose(page, "Rae", "Join waitlist");
    await expectMessage(page, "Rae", "alert", "This session has a free spot, so you can book it instead.");
    await expectCard(page, "Rae", { availability: "1 spot left", yourPlace: undefined, offer: "Book" });
    expect(stored(evidence, "waitlist", rae).length === 0, "a refused waitlist join was stored");
    await choose(page, "Rae", "Book");
    await expectMessage(page, "Rae", "status", "You're booked in, using 1 credit.");
    await evidence.step("refused-waitlist-when-not-full");
    await staff.goto(`${baseUrl}/members/${grace.id}`);
    const balance = (await staff.getByTestId("credit-balance").textContent())?.trim();
    expect(balance === "0 credits", `Grace has ${JSON.stringify(balance)} after three credit bookings from 3 credits`);

    await signIn(page, baseUrl, "Nell Ward");
    await openSchedule(page, baseUrl);
    await choose(page, "Ivy", "Book");
    await expectMessage(page, "Ivy", "alert", "You have no active membership and no credits left, so you can't book.");
    expect(!stored(evidence, "bookings", ivy).some((b) => b.memberId === nell.id), "a member without an entitlement was booked");
    await evidence.step("refused-no-entitlement");
    await expectCard(page, "Kim", { availability: "Full, 0 waiting", yourPlace: undefined, offer: "Join waitlist" });
    await choose(page, "Kim", "Join waitlist");
    await expectMessage(page, "Kim", "status", "You're on the waitlist at position 1.");
    await expectCard(page, "Kim", { availability: "Full, 1 waiting", yourPlace: "You're on the waitlist, position 1", offer: undefined });
    await expectNoOtherNames(page, othersThan("Nell Ward"), "Nell's schedule");
    await expectPhoneLayout(page, "schedule with messages");
    await evidence.step("waitlist-needs-no-entitlement");
    await openStaffSession(staff, baseUrl, kim);
    const kimRows = await staffRows(staff);
    const kimWaiting = await staffWaitlist(staff);
    expect(
      JSON.stringify(kimRows) === JSON.stringify([["Ada Lovelace", "Membership", "Booked"], ["Grace Hopper", "1 credit used", "Booked"]]),
      `staff portal shows bookings ${JSON.stringify(kimRows)} for Kim's session`,
    );
    expect(JSON.stringify(kimWaiting) === JSON.stringify(["1. Nell Ward"]), `staff portal shows waitlist ${JSON.stringify(kimWaiting)} for Kim's session`);
    evidence.note("staff portal on Kim's session after portal bookings and waitlist", { bookings: kimRows, waitlist: kimWaiting });

    const lastDay = utcDate(new Date(ivy.startsAt));
    await staff.goto(`${baseUrl}/members/${lee.id}`);
    const end = staff.getByRole("form", { name: "End membership", exact: true });
    await end.getByLabel("Last day").fill(lastDay);
    await end.getByRole("button", { name: "End membership", exact: true }).click();
    await staff.getByRole("form", { name: "Move last day", exact: true }).getByRole("status").filter({ hasText: "Last day set to" }).waitFor({ timeout: 10_000 });
    expect(evidence.readData("members").find((m) => m.id === lee.id)?.membership?.lastDay === lastDay, "Lee's last day was not stored");
    await signIn(page, baseUrl, "Lee Park");
    await openSchedule(page, baseUrl);
    await choose(page, "Ivy", "Book");
    await expectMessage(page, "Ivy", "status", "You're booked in on your membership.");
    await choose(page, "Tom", "Book");
    await expectMessage(page, "Tom", "status", "You're booked in, using 1 credit.");
    await choose(page, "Uma", "Book");
    await expectMessage(page, "Uma", "alert", "You have no active membership and no credits left, so you can't book.");
    const leeBookings = evidence.readData("bookings").filter((b) => b.memberId === lee.id);
    evidence.note("Lee's bookings with a membership last day on Ivy's session date", leeBookings);
    expect(leeBookings.find((b) => b.sessionId === ivy.id)?.entitlement.kind === "membership", "Lee's booking on her last day did not use the membership");
    expect(leeBookings.find((b) => b.sessionId === tom.id)?.entitlement.kind === "credit", "Lee's booking after her last day did not use a credit");
    expect(!leeBookings.some((b) => b.sessionId === uma.id), "Lee was booked after her last day with no credits left");
    await expectNoOtherNames(page, othersThan("Lee Park"), "Lee's schedule");
    await evidence.step("membership-last-day-respected");
    await staff.close();

    const waitMs = new Date(soon.startsAt).getTime() - Date.now() + 2_000;
    evidence.note("waiting for Sam's session to start (ms)", waitMs);
    if (waitMs > 0) await soonTab.waitForTimeout(waitMs);
    await choose(soonTab, "Sam", "Book");
    await expectMessage(soonTab, "Sam", "alert", "This session has started, so it can't be booked.");
    expect(stored(evidence, "bookings", soon).length === 0, "a booking on a started session was stored");
    await openSchedule(soonTab, baseUrl);
    expect((await card(soonTab, "Sam").count()) === 0, "a started session is still listed as upcoming");
    await soonTab.close();
    await evidence.step("refused-session-started");
  },
};
