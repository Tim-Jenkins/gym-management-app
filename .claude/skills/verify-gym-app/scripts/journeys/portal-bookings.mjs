function expect(condition, message) {
  if (!condition) throw new Error(message);
}

const PHONE = { width: 390, height: 844 };
const MINUTE_MS = 60_000;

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

function minutesFromNow(minutes) {
  const date = new Date(Date.now() + minutes * MINUTE_MS);
  date.setSeconds(0, 0);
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

async function staffJoinWaitlist(page, baseUrl, session, memberName, position) {
  await openStaffSession(page, baseUrl, session);
  const form = page.getByRole("form", { name: "Add to waitlist" });
  await form.getByLabel("Member").selectOption({ label: memberName });
  await form.getByRole("button", { name: "Add to waitlist" }).click();
  await form.getByRole("status").filter({ hasText: `Added ${memberName} to the waitlist at position ${position}.` }).waitFor({ timeout: 10_000 });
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

async function creditBalance(page, baseUrl, member) {
  await page.goto(`${baseUrl}/members/${member.id}`);
  return (await page.getByTestId("credit-balance").textContent())?.trim();
}

async function signIn(page, baseUrl, name) {
  await page.goto(`${baseUrl}/portal`);
  await page.getByRole("form", { name: "Who are you?" }).getByRole("button", { name }).click();
  await page.waitForURL(`${baseUrl}/portal/home`);
  await page.getByText(`Signed in as ${name}`).waitFor();
}

async function openMyBookings(page, baseUrl) {
  await page.goto(`${baseUrl}/portal/bookings`);
  await page.getByRole("heading", { level: 1, name: "My bookings" }).waitFor();
}

function upcoming(page, coach) {
  return page.getByTestId("my-booking").filter({ hasText: `Coach: ${coach}` });
}

function waitlistPlace(page, coach) {
  return page.getByTestId("my-waitlist-place").filter({ hasText: `Coach: ${coach}` });
}

function past(page, coach) {
  return page.getByTestId("past-booking").filter({ hasText: `Coach: ${coach}` });
}

async function coachesIn(page, testId) {
  return (await page.getByTestId(testId).allInnerTexts()).map((text) => /Coach: (\w+)/.exec(text)?.[1]);
}

async function expectList(page, testId, expected, what) {
  const coaches = await coachesIn(page, testId);
  expect(JSON.stringify(coaches) === JSON.stringify(expected), `${what} lists coaches ${JSON.stringify(coaches)}, expected ${JSON.stringify(expected)}`);
}

async function textOf(scope, testId) {
  return (await scope.getByTestId(testId).textContent())?.trim();
}

async function expectPast(page, coach, status, paid) {
  const shown = past(page, coach);
  await shown.getByTestId("past-booking-status").filter({ hasText: new RegExp(`^${status}$`) }).waitFor({ timeout: 10_000 }).catch(async () => {
    throw new Error(`${coach}'s past booking shows ${JSON.stringify(await shown.allInnerTexts())}, expected status ${status}`);
  });
  const shownPaid = await textOf(shown, "past-booking-paid");
  expect(shownPaid === paid, `${coach}'s past booking shows ${JSON.stringify(shownPaid)}, expected ${JSON.stringify(paid)}`);
}

async function expectAlert(scope, text) {
  await scope.getByRole("alert").filter({ hasText: text }).waitFor({ timeout: 10_000 }).catch(async () => {
    throw new Error(`expected alert ${JSON.stringify(text)}, got ${JSON.stringify(await scope.getByRole("alert").allTextContents())}`);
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

async function setHidden(form, name, value) {
  await form.evaluate(
    (element, [field, replacement]) => {
      const input = element.querySelector(`input[name="${field}"]`);
      if (input === null) throw new Error(`no hidden ${field} field in the form`);
      input.value = replacement;
    },
    [name, value],
  );
}

function storedBooking(evidence, id) {
  return evidence.readData("bookings").find((b) => b.id === id);
}

function storedEntry(evidence, id) {
  return evidence.readData("waitlist").find((e) => e.id === id);
}

function bookingOf(evidence, session, member) {
  return evidence.readData("bookings").find((b) => b.sessionId === session.id && b.memberId === member.id);
}

function entryOf(evidence, session, member) {
  return evidence.readData("waitlist").find((e) => e.sessionId === session.id && e.memberId === member.id);
}

export default {
  description:
    "Member portal 'My bookings' at phone size: upcoming bookings, waitlist places with position, and past and cancelled bookings with their status. Cancelling a booking uses the staff cutoff: before it a credit comes back; after it the member is warned ('You'll lose 1 credit', or a late cancellation on a membership) and must confirm. Leaving a waitlist removes the place. A tampered booking or waitlist id belonging to another member is refused. Cancelling in the portal promotes the next member on the waitlist, as staff see.",
  covers: ["src/features/member-portal/", "src/app/(member-portal)/", "src/features/bookings/"],
  async run({ page, baseUrl, evidence }) {
    const today = studioDate(new Date());
    await addClassType(page, baseUrl);
    const ada = await addMember(page, baseUrl, evidence, { name: "Ada Lovelace", email: "ada@example.com", membershipStartsOn: today });
    const grace = await addMember(page, baseUrl, evidence, { name: "Grace Hopper", email: "grace@example.com", credits: 3 });
    const nell = await addMember(page, baseUrl, evidence, { name: "Nell Ward", email: "nell@example.com", membershipStartsOn: today });
    await addMember(page, baseUrl, evidence, { name: "Bob Stone", email: "bob@example.com", membershipStartsOn: today });
    const everyone = ["Ada Lovelace", "Grace Hopper", "Nell Ward", "Bob Stone"];
    const othersThan = (name) => everyone.filter((other) => other !== name);

    const lou = await scheduleSession(page, baseUrl, evidence, { startsAt: minutesFromNow(120), coach: "Lou", capacity: 5 });
    const kim = await scheduleSession(page, baseUrl, evidence, { startsAt: daysFromNow(2, 10, 0), coach: "Kim", capacity: 1 });
    const ivy = await scheduleSession(page, baseUrl, evidence, { startsAt: daysFromNow(3, 10, 0), coach: "Ivy", capacity: 5 });
    const joy = await scheduleSession(page, baseUrl, evidence, { startsAt: daysFromNow(4, 10, 0), coach: "Joy", capacity: 1 });

    await staffBook(page, baseUrl, lou, "Ada Lovelace");
    await staffBook(page, baseUrl, lou, "Grace Hopper");
    await staffBook(page, baseUrl, kim, "Grace Hopper");
    await staffBook(page, baseUrl, ivy, "Grace Hopper");
    await staffBook(page, baseUrl, joy, "Bob Stone");
    await staffJoinWaitlist(page, baseUrl, kim, "Ada Lovelace", 1);
    await staffJoinWaitlist(page, baseUrl, kim, "Nell Ward", 2);
    await staffJoinWaitlist(page, baseUrl, joy, "Ada Lovelace", 1);
    await staffJoinWaitlist(page, baseUrl, joy, "Nell Ward", 2);
    expect((await creditBalance(page, baseUrl, grace)) === "0 credits", "Grace should have spent all 3 credits");

    const staff = await page.context().newPage();
    await page.setViewportSize(PHONE);
    await signIn(page, baseUrl, "Grace Hopper");
    await page.getByRole("navigation", { name: "Portal" }).getByRole("link", { name: "My bookings" }).click();
    await page.waitForURL(`${baseUrl}/portal/bookings`);
    await page.getByRole("heading", { level: 1, name: "My bookings" }).waitFor();
    await expectList(page, "my-booking", ["Lou", "Kim", "Ivy"], "Grace's upcoming bookings");
    const louText = await upcoming(page, "Lou").innerText();
    expect(louText.includes("Spin") && louText.includes(":"), `Lou's booking does not show its class type and time: ${JSON.stringify(louText)}`);
    expect((await textOf(upcoming(page, "Kim"), "my-booking-paid")) === "1 credit used", "Grace's Kim booking does not say it used a credit");
    expect((await page.getByTestId("my-waitlist-empty").count()) === 1, "Grace is on no waitlist but the page does not say so");
    expect((await page.getByTestId("past-bookings-empty").count()) === 1, "Grace has no past bookings but the page does not say so");
    const tapHeight = (await upcoming(page, "Kim").getByRole("button", { name: "Cancel booking" }).boundingBox())?.height ?? 0;
    expect(tapHeight >= 44, `the Cancel booking button is ${tapHeight}px tall; phone tap targets need at least 44px`);
    await expectPhoneLayout(page, "my bookings");
    await expectNoOtherNames(page, othersThan("Grace Hopper"), "Grace's bookings");
    await evidence.step("lists-upcoming-bookings");

    const graceKim = bookingOf(evidence, kim, grace);
    await upcoming(page, "Kim").getByRole("button", { name: "Cancel booking" }).click();
    await expectPast(page, "Kim", "Cancelled", "Credit returned");
    await expectList(page, "my-booking", ["Lou", "Ivy"], "Grace's upcoming bookings after cancelling Kim");
    expect(storedBooking(evidence, graceKim.id)?.status === "cancelled", `Grace's Kim booking is stored as ${JSON.stringify(storedBooking(evidence, graceKim.id))}`);
    await evidence.step("cancels-before-cutoff-credit-returned");
    const balanceAfterCancel = await creditBalance(staff, baseUrl, grace);
    expect(balanceAfterCancel === "1 credit", `Grace has ${JSON.stringify(balanceAfterCancel)} after cancelling before the cutoff`);
    await openStaffSession(staff, baseUrl, kim);
    const kimRows = await staffRows(staff);
    const kimWaiting = await staffWaitlist(staff);
    evidence.note("staff portal on Kim's session after Grace cancelled in the portal", { bookings: kimRows, waitlist: kimWaiting });
    expect(
      JSON.stringify(kimRows) === JSON.stringify([["Grace Hopper", "Credit returned", "Cancelled"], ["Ada Lovelace", "Membership", "Booked"]]),
      `staff portal shows bookings ${JSON.stringify(kimRows)} for Kim's session after the portal cancellation`,
    );
    expect(JSON.stringify(kimWaiting) === JSON.stringify(["1. Nell Ward"]), `staff portal shows waitlist ${JSON.stringify(kimWaiting)} for Kim's session`);
    await evidence.step("cancel-promotes-next-on-waitlist");

    const graceLou = bookingOf(evidence, lou, grace);
    const staleTab = await page.context().newPage();
    await staleTab.setViewportSize(PHONE);
    await openMyBookings(staleTab, baseUrl);
    await upcoming(page, "Lou").getByRole("button", { name: "Cancel booking" }).click();
    await expectAlert(upcoming(page, "Lou"), "It's less than 12 hours before the session, so this is a late cancellation. You'll lose 1 credit.");
    expect(storedBooking(evidence, graceLou.id)?.status === "booked", "a late cancellation went through before the member confirmed");
    await expectPhoneLayout(page, "late cancellation warning");
    await evidence.step("late-cancel-warns-about-credit");
    await upcoming(page, "Lou").getByRole("button", { name: "Cancel anyway" }).click();
    await expectPast(page, "Lou", "Late-cancelled", "Credit forfeited");
    expect(storedBooking(evidence, graceLou.id)?.status === "late-cancelled", `Grace's Lou booking is stored as ${JSON.stringify(storedBooking(evidence, graceLou.id))}`);
    const balanceAfterLate = await creditBalance(staff, baseUrl, grace);
    expect(balanceAfterLate === "1 credit", `Grace has ${JSON.stringify(balanceAfterLate)} after a late cancellation; the credit should be forfeited`);
    await evidence.step("late-cancel-confirmed-credit-forfeited");
    await upcoming(staleTab, "Lou").getByRole("button", { name: "Cancel booking" }).click();
    await expectAlert(upcoming(staleTab, "Lou"), "This booking is already cancelled.");
    await staleTab.close();
    await evidence.step("stale-cancel-refused");

    const adaLou = bookingOf(evidence, lou, ada);
    const ivyForm = upcoming(page, "Ivy").locator("form");
    await setHidden(ivyForm, "bookingId", adaLou.id);
    await ivyForm.evaluate((form) => {
      const input = form.ownerDocument.createElement("input");
      input.type = "hidden";
      input.name = "confirm";
      input.value = "late";
      form.appendChild(input);
    });
    await upcoming(page, "Ivy").getByRole("button", { name: "Cancel booking" }).click();
    await expectAlert(upcoming(page, "Ivy"), "You can only cancel your own bookings.");
    evidence.note("Ada's Lou booking after Grace's form sent its id", storedBooking(evidence, adaLou.id));
    expect(storedBooking(evidence, adaLou.id)?.status === "booked", "a member cancelled another member's booking");
    expect(bookingOf(evidence, ivy, grace)?.status === "booked", "a refused tampered cancel changed Grace's own booking");
    await evidence.step("cannot-cancel-another-members-booking");

    const sam = await scheduleSession(staff, baseUrl, evidence, { startsAt: nextMinuteAtLeast(50), coach: "Sam", capacity: 5 });
    await staffBook(staff, baseUrl, sam, "Ada Lovelace");
    await signIn(page, baseUrl, "Ada Lovelace");
    await openMyBookings(page, baseUrl);
    await expectList(page, "my-booking", ["Sam", "Lou", "Kim"], "Ada's upcoming bookings");
    await expectList(page, "my-waitlist-place", ["Joy"], "Ada's waitlist places");
    expect((await textOf(waitlistPlace(page, "Joy"), "my-waitlist-position")) === "Position 1 on the waitlist", "Ada's Joy waitlist place does not show position 1");
    await expectNoOtherNames(page, othersThan("Ada Lovelace"), "Ada's bookings");
    await expectPhoneLayout(page, "Ada's bookings");
    await evidence.step("promoted-booking-and-waitlist-place");
    const samTab = await page.context().newPage();
    await samTab.setViewportSize(PHONE);
    await openMyBookings(samTab, baseUrl);

    await upcoming(page, "Lou").getByRole("button", { name: "Cancel booking" }).click();
    await expectAlert(upcoming(page, "Lou"), "It's less than 12 hours before the session, so this will count as a late cancellation.");
    expect(storedBooking(evidence, adaLou.id)?.status === "booked", "Ada's late cancellation went through before she confirmed");
    await evidence.step("late-cancel-warns-on-membership");
    await upcoming(page, "Lou").getByRole("link", { name: "Keep booking" }).click();
    await page.getByRole("heading", { level: 1, name: "My bookings" }).waitFor();
    await expectList(page, "my-booking", ["Sam", "Lou", "Kim"], "Ada's upcoming bookings after keeping Lou");
    await upcoming(page, "Lou").getByRole("button", { name: "Cancel booking" }).click();
    await upcoming(page, "Lou").getByRole("button", { name: "Cancel anyway" }).click();
    await expectPast(page, "Lou", "Late-cancelled", "Membership");
    expect(storedBooking(evidence, adaLou.id)?.status === "late-cancelled", `Ada's Lou booking is stored as ${JSON.stringify(storedBooking(evidence, adaLou.id))}`);
    await evidence.step("late-cancel-on-membership");

    const nellJoy = entryOf(evidence, joy, nell);
    const adaJoy = entryOf(evidence, joy, ada);
    const joyForm = waitlistPlace(page, "Joy").locator("form");
    await setHidden(joyForm, "entryId", nellJoy.id);
    await waitlistPlace(page, "Joy").getByRole("button", { name: "Leave waitlist" }).click();
    await expectAlert(waitlistPlace(page, "Joy"), "You can only leave your own waitlist places.");
    expect(storedEntry(evidence, nellJoy.id)?.status === "waiting", "a member took another member off a waitlist");
    expect(storedEntry(evidence, adaJoy.id)?.status === "waiting", "a refused tampered leave changed Ada's own place");
    await evidence.step("cannot-leave-another-members-waitlist-place");
    await openMyBookings(page, baseUrl);
    await waitlistPlace(page, "Joy").getByRole("button", { name: "Leave waitlist" }).click();
    await page.getByTestId("my-waitlist-empty").waitFor({ timeout: 10_000 });
    expect(storedEntry(evidence, adaJoy.id)?.status === "left", `Ada's Joy waitlist entry is stored as ${JSON.stringify(storedEntry(evidence, adaJoy.id))}`);
    await evidence.step("leaves-waitlist");
    await openStaffSession(staff, baseUrl, joy);
    const joyWaiting = await staffWaitlist(staff);
    expect(JSON.stringify(joyWaiting) === JSON.stringify(["1. Nell Ward"]), `staff portal shows waitlist ${JSON.stringify(joyWaiting)} for Joy's session after Ada left`);

    await signIn(page, baseUrl, "Nell Ward");
    await openMyBookings(page, baseUrl);
    await expectList(page, "my-waitlist-place", ["Kim", "Joy"], "Nell's waitlist places");
    expect((await textOf(waitlistPlace(page, "Kim"), "my-waitlist-position")) === "Position 1 on the waitlist", "Nell did not move up Kim's waitlist after Ada was promoted");
    expect((await textOf(waitlistPlace(page, "Joy"), "my-waitlist-position")) === "Position 1 on the waitlist", "Nell did not move up Joy's waitlist after Ada left");
    await expectNoOtherNames(page, othersThan("Nell Ward"), "Nell's bookings");
    await evidence.step("waitlist-positions-move-up");
    await staff.close();

    await signIn(page, baseUrl, "Ada Lovelace");
    const waitMs = new Date(sam.startsAt).getTime() - Date.now() + 2_000;
    evidence.note("waiting for Sam's session to start (ms)", waitMs);
    if (waitMs > 0) await page.waitForTimeout(waitMs);
    await upcoming(samTab, "Sam").getByRole("button", { name: "Cancel booking" }).click();
    await expectAlert(upcoming(samTab, "Sam"), "This session has started, so the booking can't be cancelled.");
    await samTab.close();
    expect(bookingOf(evidence, sam, ada)?.status === "booked", `a booking on a started session was cancelled from a stale tab: ${JSON.stringify(bookingOf(evidence, sam, ada))}`);
    await openMyBookings(page, baseUrl);
    await expectList(page, "my-booking", ["Kim"], "Ada's upcoming bookings after Sam's session started");
    await expectList(page, "past-booking", ["Lou", "Sam"], "Ada's past and cancelled bookings");
    await expectPast(page, "Sam", "Booked", "Membership");
    await expectPhoneLayout(page, "Ada's past bookings");
    await evidence.step("past-bookings-with-status");
  },
};
