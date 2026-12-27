function expect(condition, message) {
  if (!condition) throw new Error(message);
}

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

function nextMinuteAtLeast(secondsAhead) {
  const date = new Date(Date.now() + secondsAhead * 1000);
  date.setSeconds(0, 0);
  date.setMinutes(date.getMinutes() + 1);
  return date;
}

async function expectAlert(scope, text) {
  await scope.getByRole("alert").filter({ hasText: text }).waitFor({ timeout: 10_000 }).catch(async () => {
    const shown = await scope.getByRole("alert").allTextContents();
    throw new Error(`expected alert ${JSON.stringify(text)}, got ${JSON.stringify(shown)}`);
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
  if (credits !== undefined) await sellPack(page, baseUrl, member, credits);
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

async function openSession(page, baseUrl, session) {
  await page.goto(`${baseUrl}/sessions/${session.id}`);
  await page.getByRole("heading", { level: 2, name: "Bookings" }).waitFor();
}

async function expectBookedCount(page, text) {
  await page.getByTestId("booked-count").filter({ hasText: new RegExp(`^${text}$`) }).waitFor({ timeout: 10_000 }).catch(async () => {
    throw new Error(`expected booked count ${JSON.stringify(text)}, page shows ${JSON.stringify(await page.getByTestId("booked-count").textContent())}`);
  });
}

async function book(page, memberName) {
  const form = page.getByRole("form", { name: "Book member" });
  await form.getByLabel("Member").selectOption({ label: memberName });
  await form.getByRole("button", { name: "Book" }).click();
  return form;
}

async function joinWaitlist(page, memberName) {
  const form = page.getByRole("form", { name: "Add to waitlist" });
  await form.getByLabel("Member").selectOption({ label: memberName });
  await form.getByRole("button", { name: "Add to waitlist" }).click();
  return form;
}

async function joinWaitlistAt(page, memberName, position) {
  const form = await joinWaitlist(page, memberName);
  await form.getByRole("status").filter({ hasText: `Added ${memberName} to the waitlist at position ${position}.` }).waitFor({ timeout: 10_000 });
}

async function rowTexts(page, testId) {
  const rows = page.getByTestId(testId);
  const count = await rows.count();
  const texts = [];
  for (let index = 0; index < count; index += 1) texts.push((await rows.nth(index).textContent())?.trim());
  return texts;
}

async function expectWaitlist(page, expected) {
  if (expected.length === 0) {
    await page.getByTestId("waitlist-empty").waitFor({ timeout: 10_000 });
    return;
  }
  const shown = await rowTexts(page, "waitlist-entry");
  expect(JSON.stringify(shown) === JSON.stringify(expected), `waitlist ${JSON.stringify(shown)}, expected ${JSON.stringify(expected)}`);
  const marker = await page.getByRole("list", { name: "Waitlist", exact: true }).evaluate((list) => list.ownerDocument.defaultView?.getComputedStyle(list).listStyleType);
  expect(marker === "none", `the waitlist shows each position twice: the list draws its own "${marker}" marker before the written position`);
}

async function bookingRows(page) {
  const rows = page.getByTestId("booking-row");
  const count = await rows.count();
  const cells = [];
  for (let index = 0; index < count; index += 1) cells.push((await rows.nth(index).locator("td").allTextContents()).slice(0, 3));
  return cells;
}

async function expectRows(page, expected) {
  const shown = await bookingRows(page);
  expect(JSON.stringify(shown) === JSON.stringify(expected), `booking rows ${JSON.stringify(shown)}, expected ${JSON.stringify(expected)}`);
}

async function cancelBookingOf(page, memberName) {
  await page
    .getByTestId("booking-row")
    .filter({ hasText: memberName })
    .filter({ has: page.getByRole("button", { name: "Cancel booking" }) })
    .getByRole("button", { name: "Cancel booking" })
    .click();
}

async function cancelBookingAndWait(page, memberName, status) {
  await cancelBookingOf(page, memberName);
  await page
    .getByTestId("booking-row")
    .filter({ hasText: memberName })
    .filter({ has: page.getByTestId("booking-status").filter({ hasText: new RegExp(`^${status}$`) }) })
    .first()
    .waitFor({ timeout: 10_000 });
}

async function expectBalance(page, baseUrl, member, text) {
  await page.goto(`${baseUrl}/members/${member.id}`);
  const shown = (await page.getByTestId("credit-balance").textContent())?.trim();
  expect(shown === text, `${member.name} shows a credit balance of ${JSON.stringify(shown)}, expected ${JSON.stringify(text)}`);
}

async function saveCapacity(page, baseUrl, session, capacity) {
  await openSession(page, baseUrl, session);
  const edit = page.getByRole("form", { name: "Edit session" });
  await edit.getByLabel("Capacity").fill(String(capacity));
  await edit.getByRole("button", { name: "Save changes" }).click();
  await edit.getByRole("status").filter({ hasText: "Saved." }).waitFor();
  await openSession(page, baseUrl, session);
}

function storedBookings(evidence, session) {
  return evidence.readData("bookings").filter((booking) => booking.sessionId === session.id);
}

function storedWaitlist(evidence, session) {
  return evidence.readData("waitlist").filter((entry) => entry.sessionId === session.id);
}

function removeFromWaitlist(page, memberName) {
  const form = page.getByRole("form", { name: `Remove ${memberName} from the waitlist` });
  return form.getByRole("button", { name: "Remove" }).click().then(() => form);
}

async function removeAndWait(page, memberName, expected) {
  await removeFromWaitlist(page, memberName);
  await page.getByRole("form", { name: `Remove ${memberName} from the waitlist` }).waitFor({ state: "detached", timeout: 10_000 });
  await expectWaitlist(page, expected);
}

export default {
  description:
    "Waitlist: join only a full session (not when booked or already waiting, no credit used), shown in join order with positions; cancelling a booking promotes the first member on their entitlement at that moment, skipping (and removing) anyone without one; raising capacity promotes one member per new spot; a member promoted inside the cutoff who cancels is Late-cancelled; once started a stale cancel is refused and no one is promoted; cancelling a session clears the waitlist; staff can remove a waiting member (positions close up, nothing refunded, promotion skips them) but not one already promoted or cleared.",
  covers: ["src/features/bookings/", "src/app/(staff-portal)/sessions/[id]/"],
  async run({ page, baseUrl, evidence }) {
    const today = studioDate(new Date());
    await addClassType(page, baseUrl);
    await addMember(page, baseUrl, evidence, { name: "Mia Lee", email: "mia@example.com", membershipStartsOn: today });
    const pam = await addMember(page, baseUrl, evidence, { name: "Pam Roy", email: "pam@example.com", membershipStartsOn: today });
    const carl = await addMember(page, baseUrl, evidence, { name: "Carl Diaz", email: "carl@example.com", credits: 2 });
    const dan = await addMember(page, baseUrl, evidence, { name: "Dan Ng", email: "dan@example.com", credits: 1 });
    const ola = await addMember(page, baseUrl, evidence, { name: "Ola Berg", email: "ola@example.com", credits: 1 });
    const nell = await addMember(page, baseUrl, evidence, { name: "Nell Ward", email: "nell@example.com" });

    const soonStart = nextMinuteAtLeast(50);
    const soon = await scheduleSession(page, baseUrl, evidence, { startsAt: soonStart, coach: "Cy", capacity: 1 });
    await openSession(page, baseUrl, soon);
    await book(page, "Mia Lee");
    await page.getByRole("form", { name: "Book member" }).getByRole("status").filter({ hasText: "Booked Mia Lee on their membership." }).waitFor();
    await joinWaitlistAt(page, "Pam Roy", 1);
    await expectWaitlist(page, ["1. Pam Roy"]);
    await evidence.step("soon-session-full-with-waitlist");

    const early = await scheduleSession(page, baseUrl, evidence, { startsAt: daysFromNow(2, 10, 0), coach: "Ana", capacity: 1 });
    const other = await scheduleSession(page, baseUrl, evidence, { startsAt: daysFromNow(3, 10, 0), coach: "Eve", capacity: 5 });
    const late = await scheduleSession(page, baseUrl, evidence, { startsAt: nextMinuteAtLeast(2 * 3600), coach: "Ben", capacity: 1 });

    await openSession(page, baseUrl, early);
    await expectWaitlist(page, []);
    const waitForm = await joinWaitlist(page, "Carl Diaz");
    await expectAlert(waitForm, "This session has a free spot, so book Carl Diaz instead.");
    await book(page, "Mia Lee");
    await page.getByRole("form", { name: "Book member" }).getByRole("status").filter({ hasText: "Booked Mia Lee on their membership." }).waitFor();
    await expectBookedCount(page, "1 of 1 booked");
    await joinWaitlist(page, "Mia Lee");
    await expectAlert(waitForm, "Mia Lee is already booked into this session.");
    expect(storedWaitlist(evidence, early).length === 0, "a refused waitlist join was stored");
    await evidence.step("waitlist-refused-when-not-full-or-booked");

    await joinWaitlistAt(page, "Dan Ng", 1);
    await joinWaitlistAt(page, "Nell Ward", 2);
    await joinWaitlistAt(page, "Carl Diaz", 3);
    await joinWaitlist(page, "Dan Ng");
    await expectAlert(waitForm, "Dan Ng is already on the waitlist.");
    await openSession(page, baseUrl, early);
    await expectWaitlist(page, ["1. Dan Ng", "2. Nell Ward", "3. Carl Diaz"]);
    await expectBookedCount(page, "1 of 1 booked");
    expect(storedWaitlist(evidence, early).length === 3, `expected 3 waitlist entries, stored ${JSON.stringify(storedWaitlist(evidence, early))}`);
    expect(storedBookings(evidence, early).length === 1, "joining the waitlist created a booking");
    await evidence.step("waitlist-in-join-order");
    await expectBalance(page, baseUrl, dan, "1 credit");
    await expectBalance(page, baseUrl, carl, "2 credits");
    await evidence.step("waitlist-uses-no-credit");

    await openSession(page, baseUrl, other);
    await book(page, "Dan Ng");
    await page.getByRole("form", { name: "Book member" }).getByRole("status").filter({ hasText: "Booked Dan Ng using 1 credit." }).waitFor();
    await sellPack(page, baseUrl, nell, 1);
    await evidence.step("entitlements-change-while-waiting");

    await openSession(page, baseUrl, early);
    await cancelBookingAndWait(page, "Mia Lee", "Cancelled");
    await expectBookedCount(page, "1 of 1 booked");
    await expectRows(page, [
      ["Mia Lee", "Membership", "Cancelled"],
      ["Nell Ward", "1 credit used", "Booked"],
    ]);
    await expectWaitlist(page, ["1. Carl Diaz"]);
    const removed = await rowTexts(page, "waitlist-removed");
    expect(
      JSON.stringify(removed) === JSON.stringify(["Dan Ng: no active membership or credits when a spot opened"]),
      `removed from waitlist shows ${JSON.stringify(removed)}`,
    );
    const afterCancel = storedWaitlist(evidence, early);
    evidence.note("waitlist after cancelling Mia", afterCancel);
    expect(afterCancel.find((e) => e.memberId === dan.id)?.status === "removed-no-entitlement", "Dan was not removed for having no entitlement");
    expect(afterCancel.find((e) => e.memberId === nell.id)?.status === "promoted", "Nell was not marked promoted");
    expect(storedBookings(evidence, early).find((b) => b.memberId === nell.id && b.status === "booked")?.entitlement.kind === "credit", "Nell was not booked on a credit");
    expect(!storedBookings(evidence, early).some((b) => b.memberId === dan.id), "Dan was booked without an entitlement");
    await evidence.step("cancel-promotes-first-with-entitlement");
    await expectBalance(page, baseUrl, nell, "0 credits");
    await expectBalance(page, baseUrl, dan, "0 credits");
    await expectBalance(page, baseUrl, carl, "2 credits");
    await evidence.step("promotion-spent-credit-at-that-moment");

    await openSession(page, baseUrl, early);
    await joinWaitlistAt(page, "Ola Berg", 2);
    await joinWaitlistAt(page, "Pam Roy", 3);
    await saveCapacity(page, baseUrl, early, 2);
    await expectBookedCount(page, "2 of 2 booked");
    await expectWaitlist(page, ["1. Ola Berg", "2. Pam Roy"]);
    expect(storedBookings(evidence, early).filter((b) => b.status === "booked").length === 2, "raising capacity by 1 promoted more than one member");
    await evidence.step("capacity-up-by-one-promotes-one");
    await saveCapacity(page, baseUrl, early, 5);
    await expectBookedCount(page, "4 of 5 booked");
    await expectWaitlist(page, []);
    await expectRows(page, [
      ["Mia Lee", "Membership", "Cancelled"],
      ["Nell Ward", "1 credit used", "Booked"],
      ["Carl Diaz", "1 credit used", "Booked"],
      ["Ola Berg", "1 credit used", "Booked"],
      ["Pam Roy", "Membership", "Booked"],
    ]);
    await saveCapacity(page, baseUrl, early, 6);
    await expectBookedCount(page, "4 of 6 booked");
    expect(storedBookings(evidence, early).length === 5, "saving capacity again created extra bookings");
    await evidence.step("capacity-up-promotes-the-rest-once");

    await saveCapacity(page, baseUrl, early, 4);
    await joinWaitlistAt(page, "Mia Lee", 1);
    await joinWaitlistAt(page, "Dan Ng", 2);
    await expectWaitlist(page, ["1. Mia Lee", "2. Dan Ng"]);
    await page.getByRole("form", { name: "Cancel session" }).getByRole("button", { name: "Cancel session" }).click();
    await page.getByTestId("booking-closed").filter({ hasText: "This session is cancelled" }).waitFor();
    await expectBookedCount(page, "0 of 4 booked");
    await expectWaitlist(page, []);
    expect((await page.getByRole("form", { name: "Add to waitlist" }).count()) === 0, "a cancelled session still offers the waitlist form");
    const cleared = storedWaitlist(evidence, early);
    evidence.note("waitlist after cancelling the session", cleared);
    expect(!cleared.some((e) => e.status === "waiting"), "cancelling the session left members waiting");
    expect(!storedBookings(evidence, early).some((b) => b.status === "booked"), "a member was promoted into a cancelled session");
    await evidence.step("cancel-session-clears-waitlist");
    await expectBalance(page, baseUrl, carl, "2 credits");
    await expectBalance(page, baseUrl, ola, "1 credit");
    await expectBalance(page, baseUrl, nell, "1 credit");
    await evidence.step("credits-back-after-session-cancelled");

    await openSession(page, baseUrl, late);
    await book(page, "Mia Lee");
    await page.getByRole("form", { name: "Book member" }).getByRole("status").filter({ hasText: "Booked Mia Lee on their membership." }).waitFor();
    await joinWaitlistAt(page, "Carl Diaz", 1);
    await cancelBookingAndWait(page, "Mia Lee", "Late-cancelled");
    await expectBookedCount(page, "1 of 1 booked");
    await expectRows(page, [
      ["Mia Lee", "Membership", "Late-cancelled"],
      ["Carl Diaz", "1 credit used", "Booked"],
    ]);
    await expectWaitlist(page, []);
    await evidence.step("late-cancel-promotes");
    await expectBalance(page, baseUrl, carl, "1 credit");
    await openSession(page, baseUrl, late);
    await cancelBookingAndWait(page, "Carl Diaz", "Late-cancelled");
    await expectBookedCount(page, "0 of 1 booked");
    await expectRows(page, [
      ["Mia Lee", "Membership", "Late-cancelled"],
      ["Carl Diaz", "Credit forfeited", "Late-cancelled"],
    ]);
    await expectBalance(page, baseUrl, carl, "1 credit");
    await evidence.step("promoted-member-late-cancelled-forfeits-credit");

    const leaving = await scheduleSession(page, baseUrl, evidence, { startsAt: daysFromNow(4, 10, 0), coach: "Rae", capacity: 1 });
    await openSession(page, baseUrl, leaving);
    await book(page, "Mia Lee");
    await page.getByRole("form", { name: "Book member" }).getByRole("status").filter({ hasText: "Booked Mia Lee on their membership." }).waitFor();
    await joinWaitlistAt(page, "Pam Roy", 1);
    await joinWaitlistAt(page, "Carl Diaz", 2);
    await joinWaitlistAt(page, "Ola Berg", 3);
    await joinWaitlistAt(page, "Nell Ward", 4);
    await openSession(page, baseUrl, leaving);
    await expectWaitlist(page, ["1. Pam Roy", "2. Carl Diaz", "3. Ola Berg", "4. Nell Ward"]);
    const packsBeforeLeaving = evidence.readData("class-packs");
    await removeAndWait(page, "Carl Diaz", ["1. Pam Roy", "2. Ola Berg", "3. Nell Ward"]);
    await openSession(page, baseUrl, leaving);
    await expectWaitlist(page, ["1. Pam Roy", "2. Ola Berg", "3. Nell Ward"]);
    const carlLeft = storedWaitlist(evidence, leaving).find((e) => e.memberId === carl.id);
    evidence.note("Carl's waitlist entry after leaving", carlLeft);
    expect(carlLeft?.status === "left" && carlLeft.leftAt !== null, "Carl's entry was not marked as left");
    expect(!storedBookings(evidence, leaving).some((b) => b.memberId === carl.id), "leaving the waitlist created a booking");
    await evidence.step("staff-remove-member-from-middle-of-waitlist");
    await removeAndWait(page, "Pam Roy", ["1. Ola Berg", "2. Nell Ward"]);
    expect(JSON.stringify(evidence.readData("class-packs")) === JSON.stringify(packsBeforeLeaving), "leaving the waitlist changed a class pack");
    await expectBalance(page, baseUrl, carl, "1 credit");
    await evidence.step("leaving-refunds-nothing");

    const staff = await page.context().newPage();
    await openSession(page, baseUrl, leaving);
    await expectWaitlist(page, ["1. Ola Berg", "2. Nell Ward"]);
    await openSession(staff, baseUrl, leaving);
    await cancelBookingAndWait(staff, "Mia Lee", "Cancelled");
    await expectRows(staff, [
      ["Mia Lee", "Membership", "Cancelled"],
      ["Ola Berg", "1 credit used", "Booked"],
    ]);
    await expectWaitlist(staff, ["1. Nell Ward"]);
    expect(!storedBookings(evidence, leaving).some((b) => b.memberId === pam.id || b.memberId === carl.id), "promotion booked a member who had left the waitlist");
    const promotedForm = await removeFromWaitlist(page, "Ola Berg");
    await expectAlert(promotedForm, "Ola Berg has already been promoted from the waitlist, so they can't be removed.");
    expect(storedWaitlist(evidence, leaving).find((e) => e.memberId === ola.id)?.status === "promoted", "removing a promoted member changed their entry");
    expect(storedBookings(evidence, leaving).find((b) => b.memberId === ola.id)?.status === "booked", "removing a promoted member changed their booking");
    await evidence.step("promotion-skips-removed-and-promoted-cannot-be-removed");

    await staff.getByRole("form", { name: "Cancel session" }).getByRole("button", { name: "Cancel session" }).click();
    await staff.getByTestId("booking-closed").filter({ hasText: "This session is cancelled" }).waitFor();
    const clearedForm = await removeFromWaitlist(page, "Nell Ward");
    await expectAlert(clearedForm, "Nell Ward is no longer waiting: the session was cancelled and its waitlist cleared.");
    expect(storedWaitlist(evidence, leaving).find((e) => e.memberId === nell.id)?.status === "cleared", "removing a cleared member changed their entry");
    await evidence.step("cleared-member-cannot-be-removed");
    await staff.close();

    await openSession(page, baseUrl, soon);
    const waitMs = soonStart.getTime() - Date.now() + 2_000;
    evidence.note("waiting for the soon session to start (ms)", waitMs);
    if (waitMs > 0) await page.waitForTimeout(waitMs);
    const staleCancel = page.getByRole("form", { name: "Cancel Mia Lee's booking" });
    await staleCancel.getByRole("button", { name: "Cancel booking" }).click();
    await expectAlert(staleCancel, "Mia Lee's session has already started, so the booking can't be cancelled.");
    await openSession(page, baseUrl, soon);
    await page.getByTestId("booking-closed").filter({ hasText: "This session has started" }).waitFor();
    expect((await page.getByRole("form", { name: "Add to waitlist" }).count()) === 0, "a started session still offers the waitlist form");
    expect((await page.getByRole("button", { name: "Cancel booking" }).count()) === 0, "a started session still offers Cancel booking");
    await expectBookedCount(page, "1 of 1 booked");
    await expectWaitlist(page, ["1. Pam Roy"]);
    expect(storedBookings(evidence, soon).every((b) => b.status === "booked"), `a booking changed after the session started: ${JSON.stringify(storedBookings(evidence, soon))}`);
    expect(!storedBookings(evidence, soon).some((b) => b.memberId === pam.id), "Pam was promoted after the session started");
    await evidence.step("no-cancel-or-promotion-once-started");
  },
};
