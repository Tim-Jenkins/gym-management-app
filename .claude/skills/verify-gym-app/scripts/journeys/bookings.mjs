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

async function expectBalance(page, baseUrl, member, text) {
  await page.goto(`${baseUrl}/members/${member.id}`);
  const shown = (await page.getByTestId("credit-balance").textContent())?.trim();
  expect(shown === text, `${member.name} shows a credit balance of ${JSON.stringify(shown)}, expected ${JSON.stringify(text)}`);
}

function storedBookings(evidence, session) {
  return evidence.readData("bookings").filter((booking) => booking.sessionId === session.id);
}

export default {
  description:
    "Bookings: book on a membership or a credit, refuse with no entitlement / already booked / full / cancelled / started, cancel before the cutoff (credit back) and after it (credit forfeited), refuse a cancel once the session has started, cancel a session (every booking cancelled, credits back), and session edits limited by bookings.",
  covers: ["src/features/bookings/", "src/app/(staff-portal)/sessions/[id]/"],
  async run({ page, baseUrl, evidence }) {
    const today = studioDate(new Date());
    await addClassType(page, baseUrl);
    const mia = await addMember(page, baseUrl, evidence, { name: "Mia Lee", email: "mia@example.com", membershipStartsOn: today, credits: 1 });
    const carl = await addMember(page, baseUrl, evidence, { name: "Carl Diaz", email: "carl@example.com", credits: 2 });
    const dan = await addMember(page, baseUrl, evidence, { name: "Dan Ng", email: "dan@example.com", credits: 1 });
    await addMember(page, baseUrl, evidence, { name: "Nell Ward", email: "nell@example.com" });
    const packOf = (member) => evidence.readData("class-packs").find((pack) => pack.memberId === member.id);

    const early = await scheduleSession(page, baseUrl, evidence, { startsAt: daysFromNow(2, 10, 0), coach: "Ana", capacity: 2 });
    const late = await scheduleSession(page, baseUrl, evidence, { startsAt: nextMinuteAtLeast(2 * 3600), coach: "Ben", capacity: 5 });
    const soonStart = nextMinuteAtLeast(40);
    const soon = await scheduleSession(page, baseUrl, evidence, { startsAt: soonStart, coach: "Cy", capacity: 5 });
    const soonPage = await page.context().newPage();
    await openSession(soonPage, baseUrl, soon);
    await soonPage.getByRole("form", { name: "Book member" }).waitFor();
    const miaOnSoon = await book(soonPage, "Mia Lee");
    await miaOnSoon.getByRole("status").filter({ hasText: "Booked Mia Lee on their membership." }).waitFor();
    await soonPage.getByRole("form", { name: "Cancel Mia Lee's booking" }).waitFor();
    await evidence.step("set-up-members-and-sessions");

    await openSession(page, baseUrl, early);
    await expectBookedCount(page, "0 of 2 booked");
    await page.getByTestId("bookings-empty").waitFor();
    const bookForm = page.getByRole("form", { name: "Book member" });
    await bookForm.getByRole("button", { name: "Book" }).click();
    await expectAlert(bookForm, "Choose a member to book");

    await book(page, "Mia Lee");
    await bookForm.getByRole("status").filter({ hasText: "Booked Mia Lee on their membership." }).waitFor();
    await expectBookedCount(page, "1 of 2 booked");
    await expectRows(page, [["Mia Lee", "Membership", "Booked"]]);
    await evidence.step("booked-on-membership");

    await book(page, "Nell Ward");
    await expectAlert(bookForm, "Nell Ward has no active membership and no credits left, so they can't be booked.");
    await book(page, "Mia Lee");
    await expectAlert(bookForm, "Mia Lee is already booked into this session.");
    await expectBookedCount(page, "1 of 2 booked");
    expect(storedBookings(evidence, early).length === 1, "a refused booking was stored");
    await evidence.step("no-entitlement-and-already-booked-refused");

    await book(page, "Carl Diaz");
    await bookForm.getByRole("status").filter({ hasText: "Booked Carl Diaz using 1 credit." }).waitFor();
    await expectBookedCount(page, "2 of 2 booked");
    await book(page, "Dan Ng");
    await expectAlert(bookForm, "This session is full.");
    await expectRows(page, [
      ["Mia Lee", "Membership", "Booked"],
      ["Carl Diaz", "1 credit used", "Booked"],
    ]);
    const stored = storedBookings(evidence, early);
    evidence.note("bookings after filling the session", stored);
    expect(stored.find((b) => b.memberId === mia.id)?.entitlement.kind === "membership", "Mia's booking did not store the membership");
    expect(stored.find((b) => b.memberId === carl.id)?.entitlement.packId === packOf(carl).id, "Carl's booking did not store the pack it used");
    expect(!stored.some((b) => b.memberId === dan.id), "Dan was booked into a full session");
    await evidence.step("credit-booking-and-full-session");

    await expectBalance(page, baseUrl, mia, "1 credit");
    await expectBalance(page, baseUrl, carl, "1 credit");
    await expectBalance(page, baseUrl, dan, "1 credit");
    await evidence.step("balances-after-booking");

    await openSession(page, baseUrl, early);
    const edit = page.getByRole("form", { name: "Edit session" });
    await edit.getByLabel("Capacity").fill("1");
    await edit.getByLabel("Starts at").fill(wallClock(daysFromNow(2, 11, 0)));
    await edit.getByRole("button", { name: "Save changes" }).click();
    await expectAlert(edit, "2 members are booked, so the capacity can't go below 2");
    await expectAlert(edit, "This session has bookings, so its start time can't change");
    const unchanged = evidence.readData("sessions").find((s) => s.id === early.id);
    expect(unchanged.capacity === 2 && unchanged.startsAt === early.startsAt, `a refused edit changed the session: ${JSON.stringify(unchanged)}`);
    await evidence.step("edits-limited-by-bookings");

    await openSession(page, baseUrl, early);
    await cancelBookingOf(page, "Carl Diaz");
    await expectBookedCount(page, "1 of 2 booked");
    await expectRows(page, [
      ["Mia Lee", "Membership", "Booked"],
      ["Carl Diaz", "Credit returned", "Cancelled"],
    ]);
    await book(page, "Dan Ng");
    await bookForm.getByRole("status").filter({ hasText: "Booked Dan Ng using 1 credit." }).waitFor();
    await expectBookedCount(page, "2 of 2 booked");
    await evidence.step("cancelled-before-cutoff-spot-reused");
    await expectBalance(page, baseUrl, carl, "2 credits");
    await expectBalance(page, baseUrl, dan, "0 credits");
    await evidence.step("credit-returned-before-cutoff");

    await openSession(page, baseUrl, late);
    await book(page, "Carl Diaz");
    await bookForm.getByRole("status").filter({ hasText: "Booked Carl Diaz using 1 credit." }).waitFor();
    await book(page, "Mia Lee");
    await bookForm.getByRole("status").filter({ hasText: "Booked Mia Lee on their membership." }).waitFor();
    await expectBookedCount(page, "2 of 5 booked");
    await cancelBookingOf(page, "Carl Diaz");
    await expectBookedCount(page, "1 of 5 booked");
    await cancelBookingOf(page, "Mia Lee");
    await expectBookedCount(page, "0 of 5 booked");
    await expectRows(page, [
      ["Carl Diaz", "Credit forfeited", "Late-cancelled"],
      ["Mia Lee", "Membership", "Late-cancelled"],
    ]);
    expect(
      storedBookings(evidence, late).every((b) => b.status === "late-cancelled"),
      `bookings cancelled within 12 hours are not late-cancelled: ${JSON.stringify(storedBookings(evidence, late))}`,
    );
    await evidence.step("late-cancelled-after-cutoff");
    await expectBalance(page, baseUrl, carl, "1 credit");
    await expectBalance(page, baseUrl, mia, "1 credit");
    await evidence.step("credit-forfeited-after-cutoff");

    await openSession(page, baseUrl, late);
    await edit.getByLabel("Starts at").fill(wallClock(nextMinuteAtLeast(3 * 3600)));
    await edit.getByRole("button", { name: "Save changes" }).click();
    await expectAlert(edit, "This session has bookings, so its start time can't change");
    await evidence.step("start-fixed-after-only-cancelled-bookings");

    await openSession(page, baseUrl, early);
    await edit.getByLabel("Capacity").fill("3");
    await edit.getByRole("button", { name: "Save changes" }).click();
    await edit.getByRole("status").filter({ hasText: "Saved." }).waitFor();
    await openSession(page, baseUrl, early);
    await expectBookedCount(page, "2 of 3 booked");
    await book(page, "Carl Diaz");
    await bookForm.getByRole("status").filter({ hasText: "Booked Carl Diaz using 1 credit." }).waitFor();
    await expectBookedCount(page, "3 of 3 booked");
    const stalePage = await page.context().newPage();
    await openSession(stalePage, baseUrl, early);
    await evidence.step("full-again-before-cancelling-session");

    await page.getByRole("form", { name: "Cancel session" }).getByRole("button", { name: "Cancel session" }).click();
    await page.getByTestId("session-cancelled").waitFor();
    await page.getByTestId("booking-closed").filter({ hasText: "This session is cancelled" }).waitFor();
    await expectBookedCount(page, "0 of 3 booked");
    await expectRows(page, [
      ["Mia Lee", "Membership", "Cancelled"],
      ["Carl Diaz", "Credit returned", "Cancelled"],
      ["Dan Ng", "Credit returned", "Cancelled"],
      ["Carl Diaz", "Credit returned", "Cancelled"],
    ]);
    expect((await page.getByRole("form", { name: "Book member" }).count()) === 0, "a cancelled session still offers the booking form");
    await evidence.step("session-cancelled");

    const staleBook = await book(stalePage, "Nell Ward");
    await expectAlert(staleBook, "This session is cancelled, so no one can be booked into it.");
    await stalePage.getByRole("form", { name: "Cancel session" }).getByRole("button", { name: "Cancel session" }).click();
    await expectAlert(stalePage.getByRole("form", { name: "Cancel session" }), "This session is already cancelled.");
    expect(storedBookings(evidence, early).length === 4, "a stale form changed the bookings of a cancelled session");
    await stalePage.close();
    await evidence.step("stale-forms-refused-on-cancelled-session");

    await expectBalance(page, baseUrl, carl, "1 credit");
    await expectBalance(page, baseUrl, dan, "1 credit");
    await expectBalance(page, baseUrl, mia, "1 credit");
    const packs = evidence.readData("class-packs");
    evidence.note("class packs after cancelling the session", packs);
    expect(packOf(carl).creditsUsed === 1, `Carl should have used only the forfeited credit, used ${packOf(carl).creditsUsed}`);
    expect(packOf(dan).creditsUsed === 0 && packOf(mia).creditsUsed === 0, "Dan's or Mia's credit was not returned");
    await page.goto(`${baseUrl}/sessions`);
    const earlyRow = page.getByTestId("session-row").filter({ hasText: "Ana" });
    expect((await earlyRow.getByTestId("session-status").textContent()) === "Cancelled", "the schedule does not show the session as cancelled");
    expect((await page.getByTestId("session-row").filter({ hasText: "Ben" }).getByTestId("session-status").textContent()) === "Scheduled", "another session shows as cancelled");
    await evidence.step("credits-returned-after-session-cancelled");

    const waitMs = soonStart.getTime() - Date.now() + 2_000;
    evidence.note("waiting for the soon session to start (ms)", waitMs);
    if (waitMs > 0) await page.waitForTimeout(waitMs);
    const staleCancel = soonPage.getByRole("form", { name: "Cancel Mia Lee's booking" });
    await staleCancel.getByRole("button", { name: "Cancel booking" }).click();
    await expectAlert(staleCancel, "Mia Lee's session has already started, so the booking can't be cancelled.");
    expect(storedBookings(evidence, soon).every((b) => b.status === "booked"), `staff cancelled a booking on a session that has started: ${JSON.stringify(storedBookings(evidence, soon))}`);
    await evidence.step("cancel-refused-once-started");
    const startedForm = await book(soonPage, "Dan Ng");
    await expectAlert(startedForm, "This session has started, so no one can be booked into it.");
    expect(!storedBookings(evidence, soon).some((b) => b.memberId === dan.id), "a member was booked into a session that has started");
    await openSession(soonPage, baseUrl, soon);
    await soonPage.getByTestId("booking-closed").filter({ hasText: "This session has started" }).waitFor();
    expect((await soonPage.getByRole("button", { name: "Cancel booking" }).count()) === 0, "a started session still offers Cancel booking");
    await soonPage.close();
    await evidence.step("booking-refused-once-started");
  },
};
