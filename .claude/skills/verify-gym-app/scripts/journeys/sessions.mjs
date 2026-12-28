import { clockTime, daysFromNow, expectServerInStudioTimeZone, studioDate, wallClock } from "./lib/studio-clock.mjs";
import { signInAsStaff, signInAsStaffWith, STAFF } from "./lib/staff.mjs";
import { waitForHydration, whilePosting, withoutScripts, withScriptsHeld } from "./lib/before-scripts.mjs";

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

function nextMinuteAtLeast(secondsAhead) {
  const date = new Date(Date.now() + secondsAhead * 1000);
  date.setSeconds(0, 0);
  date.setMinutes(date.getMinutes() + 1);
  return date;
}

async function addClassType(page, baseUrl, { name, duration, capacity }) {
  await page.goto(`${baseUrl}/class-types`);
  const form = page.getByRole("form", { name: "Add class type" });
  await form.getByLabel("Name").fill(name);
  await form.getByLabel("Default duration (minutes)").fill(duration);
  await form.getByLabel("Default capacity").fill(capacity);
  await form.getByRole("button", { name: "Add class type" }).click();
  await form.getByRole("status").filter({ hasText: `Added ${name}.` }).waitFor();
}

async function schedule(form, { classType, startsAt, coach, capacity }) {
  if (classType !== undefined) await form.getByLabel("Class type").selectOption({ label: classType });
  await form.getByLabel("Starts at").fill(startsAt);
  await form.getByLabel("Coach").fill(coach);
  if (capacity !== undefined) await form.getByLabel("Capacity").fill(capacity);
  await form.getByRole("button", { name: "Schedule session" }).click();
}

async function expectAlert(form, text) {
  await form.getByRole("alert").filter({ hasText: text }).waitFor({ timeout: 10_000 }).catch(async () => {
    const shown = await form.getByRole("alert").allTextContents();
    throw new Error(`expected alert ${JSON.stringify(text)}, got ${JSON.stringify(shown)}`);
  });
}

async function rowCells(page) {
  const rows = page.getByTestId("session-row");
  const count = await rows.count();
  const cells = [];
  for (let index = 0; index < count; index += 1) cells.push(await rows.nth(index).locator("td").allTextContents());
  return cells;
}

async function shownInForm(form) {
  return {
    classType: await form.getByLabel("Class type").evaluate((select) => select.options[select.selectedIndex].text),
    startsAt: await form.getByLabel("Starts at").inputValue(),
    coach: await form.getByLabel("Coach").inputValue(),
    capacity: await form.getByLabel("Capacity").inputValue(),
  };
}

async function expectShown(form, expected, situation) {
  const shown = await shownInForm(form);
  expect(JSON.stringify(shown) === JSON.stringify(expected), `${situation}: the form shows ${JSON.stringify(shown)}, expected ${JSON.stringify(expected)}`);
}

const BLANK_FORM = { classType: "Choose a class type", startsAt: "", coach: "", capacity: "" };

function storedByCoach(evidence, coach) {
  return evidence.readData("sessions").find((session) => session.coach === coach);
}

export default {
  description:
    "Sessions: schedule from a class type with capacity pre-filled, refuse past starts and capacity below 1, list by start with end time, edit coach/start/capacity before the start and only the coach after it.",
  covers: ["src/features/sessions/", "src/app/(staff-portal)/(signed-in)/sessions/"],
  async run({ page, baseUrl, databaseUrl, evidence }) {
    await signInAsStaff({ page, baseUrl, databaseUrl });
    await expectServerInStudioTimeZone(baseUrl);
    await page.goto(`${baseUrl}/sessions`);
    await page.getByRole("heading", { level: 1, name: "Sessions" }).waitFor();
    await page.getByTestId("sessions-need-class-type").waitFor();
    expect((await page.getByRole("form", { name: "Schedule session" }).count()) === 0, "schedule form shown with no class types");
    await evidence.step("needs-a-class-type");

    await addClassType(page, baseUrl, { name: "Spin", duration: "45", capacity: "20" });
    await addClassType(page, baseUrl, { name: "Yoga", duration: "60", capacity: "12" });
    await page.goto(`${baseUrl}/sessions`);
    await page.getByTestId("sessions-empty").waitFor();
    const form = page.getByRole("form", { name: "Schedule session" });
    await form.getByLabel("Class type").selectOption({ label: "Spin" });
    expect((await form.getByLabel("Capacity").inputValue()) === "20", "capacity not pre-filled from Spin's default of 20");
    await form.getByLabel("Class type").selectOption({ label: "Yoga" });
    expect((await form.getByLabel("Capacity").inputValue()) === "12", "capacity not pre-filled from Yoga's default of 12");
    await evidence.step("capacity-prefilled-from-class-type");

    await page.reload();
    await schedule(form, { startsAt: "", coach: "  ", capacity: "" });
    await expectAlert(form, "Choose a class type");
    await expectAlert(form, "Enter the start date and time");
    await expectAlert(form, "Enter the coach's name");
    await expectAlert(form, "Enter the capacity as a whole number of places above zero");
    expect(evidence.readData("sessions").length === 0, "a blank form stored a session");
    await evidence.step("blank-form-refused");

    const pastStart = wallClock(daysFromNow(-1, 9, 0));
    await schedule(form, { classType: "Spin", startsAt: pastStart, coach: "Ana", capacity: "0" });
    await expectAlert(form, "Choose a start time in the future");
    await expectAlert(form, "Enter the capacity as a whole number of places above zero");
    expect(evidence.readData("sessions").length === 0, "a past start or zero capacity stored a session");
    await evidence.step("past-start-and-zero-capacity-refused");

    evidence.note("form after a refused submission", await shownInForm(form));
    await expectShown(form, { classType: "Spin", startsAt: pastStart, coach: "Ana", capacity: "0" }, "after a refused submission");
    await evidence.step("refused-submission-keeps-what-was-entered");
    await form.getByLabel("Class type").selectOption({ label: "Yoga" });
    expect((await form.getByLabel("Capacity").inputValue()) === "12", "picking a class type after a refused submission did not pre-fill Yoga's default capacity of 12");

    const heldPastStart = wallClock(daysFromNow(-2, 11, 0));
    await withScriptsHeld(page, async (early, { holdScripts, releaseScripts }) => {
      await signInAsStaffWith(early, baseUrl, STAFF);
      holdScripts();
      await early.goto(`${baseUrl}/sessions`, { waitUntil: "commit" });
      const earlyForm = early.getByRole("form", { name: "Schedule session" });
      const classType = earlyForm.getByLabel("Class type");
      await classType.selectOption({ label: "Yoga" });
      await earlyForm.getByLabel("Starts at").fill(heldPastStart);
      await earlyForm.getByLabel("Coach").fill("Fern");
      await earlyForm.getByLabel("Capacity").fill("7");
      releaseScripts();
      await waitForHydration(classType);
      await earlyForm.getByRole("button", { name: "Schedule session" }).click();
      await expectAlert(earlyForm, "Choose a start time in the future");
      evidence.note("form after a refused submission filled in before the page's scripts ran", await shownInForm(earlyForm));
      await expectShown(earlyForm, { classType: "Yoga", startsAt: heldPastStart, coach: "Fern", capacity: "7" }, "after a refused submission filled in before the page's scripts ran");
    });
    expect(evidence.readData("sessions").length === 0, "a past start filled in before the page's scripts ran stored a session");
    await evidence.step("refused-before-scripts-ran-keeps-what-was-entered");

    const yogaStart = daysFromNow(2, 10, 0);
    await schedule(form, { classType: "Yoga", startsAt: wallClock(yogaStart), coach: " Ana ", capacity: "12" });
    await form.getByRole("status").filter({ hasText: "Scheduled Yoga" }).waitFor();
    await expectShown(form, BLANK_FORM, "after a successful submission");
    const spinStart = daysFromNow(1, 18, 0);
    await schedule(form, { classType: "Spin", startsAt: wallClock(spinStart), coach: "Ben", capacity: "15" });
    await form.getByRole("status").filter({ hasText: "Scheduled Spin" }).waitFor();
    await page.reload();
    await page.getByTestId("session-row").nth(1).waitFor();
    let cells = await rowCells(page);
    expect(cells.length === 2, `expected 2 rows, got ${cells.length}`);
    expect(cells[0][0] === "Spin" && cells[1][0] === "Yoga", `expected Spin (tomorrow) before Yoga, got ${JSON.stringify(cells)}`);
    expect(cells[0][1].includes("18:00") && cells[0][2] === "18:45", `Spin row should start 18:00 and end 18:45: ${JSON.stringify(cells[0])}`);
    expect(cells[1][1].includes("10:00") && cells[1][2] === "11:00", `Yoga row should start 10:00 and end 11:00: ${JSON.stringify(cells[1])}`);
    expect(cells[0][3] === "Ben" && cells[0][4] === "15", `Spin row coach/capacity wrong: ${JSON.stringify(cells[0])}`);
    expect(cells[1][3] === "Ana" && cells[1][4] === "12", `Yoga row coach/capacity wrong: ${JSON.stringify(cells[1])}`);
    expect(cells[0][5] === "Scheduled" && cells[1][5] === "Scheduled", `new sessions should show status Scheduled: ${JSON.stringify(cells)}`);
    const yoga = storedByCoach(evidence, "Ana");
    expect(yoga !== undefined, "Yoga session with coach Ana (trimmed) not stored");
    expect(new Date(yoga.startsAt).getTime() === yogaStart.getTime(), `stored Yoga start ${yoga.startsAt} is not ${yogaStart.toISOString()}`);
    expect(yoga.capacity === 12 && yoga.durationMinutes === 60, `stored Yoga session wrong: ${JSON.stringify(yoga)}`);
    evidence.note("stored sessions", evidence.readData("sessions"));
    await evidence.step("two-sessions-in-start-order");

    const noScriptsStart = daysFromNow(3, 7, 30);
    await withoutScripts(page, async (noScripts) => {
      await signInAsStaffWith(noScripts, baseUrl, STAFF);
      await noScripts.goto(`${baseUrl}/sessions`);
      const noScriptsForm = noScripts.getByRole("form", { name: "Schedule session" });
      await schedule(noScriptsForm, { classType: "Yoga", startsAt: wallClock(noScriptsStart), coach: "Noor", capacity: "9" });
      await noScriptsForm.getByRole("status").filter({ hasText: "Scheduled Yoga" }).waitFor();
    });
    const noScriptsYoga = storedByCoach(evidence, "Noor");
    const yogaType = evidence.readData("class-types").find((classType) => classType.name === "Yoga");
    expect(
      noScriptsYoga !== undefined && noScriptsYoga.classTypeId === yogaType.id && noScriptsYoga.capacity === 9 && new Date(noScriptsYoga.startsAt).getTime() === noScriptsStart.getTime(),
      `session scheduled with the page's scripts not run was not stored as typed (Yoga, ${noScriptsStart.toISOString()}, capacity 9): ${JSON.stringify(noScriptsYoga)}`,
    );
    await evidence.step("scheduled-without-scripts");

    const earlyStart = daysFromNow(3, 8, 30);
    await withScriptsHeld(page, async (early, { holdScripts, releaseScripts }) => {
      await signInAsStaffWith(early, baseUrl, STAFF);
      holdScripts();
      await early.goto(`${baseUrl}/sessions`, { waitUntil: "commit" });
      const earlyForm = early.getByRole("form", { name: "Schedule session" });
      const classType = earlyForm.getByLabel("Class type");
      await classType.selectOption({ label: "Yoga" });
      await earlyForm.getByLabel("Starts at").fill(wallClock(earlyStart));
      await earlyForm.getByLabel("Coach").fill("Ezra");
      await earlyForm.getByLabel("Capacity").fill("7");
      releaseScripts();
      await waitForHydration(classType);
      const shownWhileSaving = await whilePosting(
        early,
        () => earlyForm.getByRole("button", { name: "Schedule session" }).click(),
        () => classType.evaluate((select) => select.options[select.selectedIndex].text),
      );
      expect(shownWhileSaving === "Yoga", `the class type chosen before the page's scripts ran changed to ${JSON.stringify(shownWhileSaving)} once React took over the form`);
      await earlyForm.getByRole("status").filter({ hasText: "Scheduled Yoga" }).waitFor();
    });
    const earlyYoga = storedByCoach(evidence, "Ezra");
    expect(
      earlyYoga !== undefined && earlyYoga.classTypeId === yogaType.id && earlyYoga.capacity === 7 && new Date(earlyYoga.startsAt).getTime() === earlyStart.getTime(),
      `session filled in before the page's scripts ran was not stored as typed (Yoga, ${earlyStart.toISOString()}, capacity 7): ${JSON.stringify(earlyYoga)}`,
    );
    await evidence.step("scheduled-before-scripts-ran");

    await page.getByTestId("session-row").filter({ hasText: "Yoga" }).getByRole("link", { name: "Edit" }).click();
    await page.getByRole("heading", { level: 1, name: "Edit session" }).waitFor();
    const edit = page.getByRole("form", { name: "Edit session" });
    await edit.getByLabel("Capacity").fill("0");
    await edit.getByLabel("Starts at").fill(wallClock(daysFromNow(-1, 10, 0)));
    await edit.getByRole("button", { name: "Save changes" }).click();
    await expectAlert(edit, "Enter the capacity as a whole number of places above zero");
    await expectAlert(edit, "Choose a start time in the future");
    expect(storedByCoach(evidence, "Ana").capacity === 12, "an invalid edit changed the stored capacity");
    await evidence.step("edit-refuses-zero-capacity-and-past-start");

    const movedYogaStart = daysFromNow(2, 9, 0);
    await edit.getByLabel("Coach").fill("Dee");
    await edit.getByLabel("Starts at").fill(wallClock(movedYogaStart));
    await edit.getByLabel("Capacity").fill("14");
    await edit.getByRole("button", { name: "Save changes" }).click();
    await edit.getByRole("status").filter({ hasText: "Saved." }).waitFor();
    const moved = storedByCoach(evidence, "Dee");
    expect(moved !== undefined && moved.id === yoga.id, "coach change to Dee not stored on the Yoga session");
    expect(moved.capacity === 14 && new Date(moved.startsAt).getTime() === movedYogaStart.getTime(), `Yoga edit not stored: ${JSON.stringify(moved)}`);
    await page.getByRole("link", { name: "Back to schedule" }).click();
    await page.getByRole("heading", { level: 1, name: "Sessions" }).waitFor();
    cells = await rowCells(page);
    const yogaRow = cells.find((row) => row[0] === "Yoga");
    expect(yogaRow[1].includes("09:00") && yogaRow[2] === "10:00" && yogaRow[3] === "Dee" && yogaRow[4] === "14", `Yoga row after edit: ${JSON.stringify(yogaRow)}`);
    await evidence.step("future-session-edited");

    const soonStart = nextMinuteAtLeast(25);
    await schedule(form, { classType: "Spin", startsAt: wallClock(soonStart), coach: "Cy", capacity: "10" });
    await form.getByRole("status").filter({ hasText: "Scheduled Spin" }).waitFor();
    await page.reload();
    cells = await rowCells(page);
    const soonEnd = new Date(soonStart.getTime() + 45 * 60_000);
    const soonEndShown = studioDate(soonEnd) === studioDate(soonStart) ? cells[0][2] === clockTime(soonEnd) : cells[0][2].endsWith(`, ${clockTime(soonEnd)}`) && cells[0][2] !== clockTime(soonEnd);
    expect(cells[0][3] === "Cy" && soonEndShown, `soon session should be first, ending ${soonEnd.toString()}: ${JSON.stringify(cells)}`);
    await page.getByTestId("session-row").filter({ hasText: "Cy" }).getByRole("link", { name: "Edit" }).click();
    await page.getByRole("heading", { level: 1, name: "Edit session" }).waitFor();
    expect((await page.getByTestId("session-started").count()) === 0, "session marked started before its start time");
    await edit.getByLabel("Capacity").waitFor();
    await evidence.step("soon-session-editable-before-start");

    const waitMs = soonStart.getTime() - Date.now() + 2_000;
    evidence.note("waiting for the session to start (ms)", waitMs);
    await page.waitForTimeout(waitMs);
    await edit.getByLabel("Capacity").fill("5");
    await edit.getByRole("button", { name: "Save changes" }).click();
    await expectAlert(edit, "The session has started, so its capacity can't change");
    expect(storedByCoach(evidence, "Cy").capacity === 10, "capacity changed after the session started");
    await evidence.step("capacity-refused-after-start");

    await page.reload();
    await page.getByTestId("session-started").waitFor();
    expect((await edit.getByLabel("Capacity").count()) === 0, "capacity still editable after start");
    expect((await edit.getByLabel("Starts at").count()) === 0, "start time still editable after start");
    await edit.getByLabel("Coach").fill("Eve");
    await edit.getByRole("button", { name: "Save changes" }).click();
    await edit.getByRole("status").filter({ hasText: "Saved." }).waitFor();
    const started = storedByCoach(evidence, "Eve");
    expect(started !== undefined && started.capacity === 10, `coach change after start not stored, or capacity changed: ${JSON.stringify(started)}`);
    expect(new Date(started.startsAt).getTime() === soonStart.getTime(), "start time changed after the session started");
    await evidence.step("coach-changed-after-start");
  },
};
