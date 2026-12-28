import { clockTime, expectServerInStudioTimeZone, studioDate } from "./lib/studio-clock.mjs";
import { signIn, signOutIfSignedIn } from "./lib/members.mjs";
import { signInAsStaff } from "./lib/staff.mjs";

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

export default {
  description: "Demo data: an empty gym offers it to signed-in staff on the home page; two tabs pressing it at once load it exactly once (the other is refused) and only the loading tab shows the demo password; every demo member gets an account and signs in to the member portal with that password; it fills members, class types, a past week and two weeks ahead of sessions, bookings (past, upcoming, one inside the cutoff), a full session with a waitlist that promotes on cancelling, class packs (one nearly used up) and a membership with a last day next week, all obeying the domain rules; and the offer goes away.",
  covers: ["src/features/demo-data/", "src/app/(staff-portal)/(signed-in)/page.tsx", "src/lib/server/auth.ts", "src/lib/server/env.ts", "src/lib/server/store.ts"],
  async run({ page, baseUrl, databaseUrl, evidence }) {
    await signInAsStaff({ page, baseUrl, databaseUrl });
    await expectServerInStudioTimeZone(baseUrl);
    await page.goto(baseUrl);
    const form = page.getByRole("form", { name: "Load demo data" });
    await form.waitFor();
    expect(evidence.readData("members").length === 0, "run should start this journey with an empty gym");
    await evidence.step("offered-when-empty");

    const otherTab = await page.context().newPage();
    await otherTab.goto(baseUrl);
    const otherForm = otherTab.getByRole("form", { name: "Load demo data" });
    await otherForm.waitFor();
    await Promise.all([
      form.getByRole("button", { name: "Load demo data" }).click(),
      otherForm.getByRole("button", { name: "Load demo data" }).click(),
    ]);
    const loadedMessage = "Loaded 12 members, 5 class types and 37 sessions.";
    const refusedMessage = "The gym already has data, so demo data wasn't loaded.";
    const outcomes = [];
    let demoPassword;
    for (const tab of [page, otherTab]) {
      const loaded = tab.getByRole("status").filter({ hasText: loadedMessage });
      const refused = tab.getByRole("alert").filter({ hasText: refusedMessage });
      await loaded.or(refused).waitFor({ timeout: 15_000 });
      const outcome = (await loaded.count()) > 0 ? "loaded" : "refused";
      outcomes.push(outcome);
      const shownPassword = tab.getByTestId("demo-password");
      if (outcome === "loaded") demoPassword = (await shownPassword.textContent())?.trim();
      else expect((await shownPassword.count()) === 0, "the refused tab shows the demo password");
    }
    evidence.note("outcomes", outcomes);
    expect(outcomes.filter((outcome) => outcome === "loaded").length === 1, `exactly one tab should load, got ${outcomes.join(", ")}`);
    expect(typeof demoPassword === "string" && demoPassword.length >= 8, `the loading tab should show the demo password, showed ${JSON.stringify(demoPassword)}`);
    await (outcomes[0] === "loaded" ? page : otherTab).bringToFront();
    await evidence.step("loaded-shows-demo-password");
    await otherTab.close();

    const members = evidence.readData("members");
    const classTypes = evidence.readData("class-types");
    const sessions = evidence.readData("sessions");
    const bookings = evidence.readData("bookings");
    const waitlist = evidence.readData("waitlist");
    const packs = evidence.readData("class-packs");
    evidence.note("stored", {
      members: members.length,
      classTypes: classTypes.length,
      sessions: sessions.length,
      bookings: bookings.length,
      waitlist: waitlist.length,
      classPacks: packs.length,
    });
    expect(members.length === 12, `expected 12 members, stored ${members.length}`);
    expect(classTypes.length === 5, `expected 5 class types, stored ${classTypes.length}`);
    expect(sessions.length === 37, `expected 37 sessions, stored ${sessions.length}`);
    expect(new Set(members.map((member) => member.email)).size === members.length, "member emails should be unique");
    const memberAccounts = evidence.readData("accounts").filter((account) => account.kind === "member");
    expect(memberAccounts.length === 12, `every demo member should have an account, stored ${memberAccounts.length} member accounts`);
    expect(
      members.every((member) => memberAccounts.some((account) => account.id === member.accountId && account.email === member.email)),
      "every demo member should be linked to the account with their email",
    );
    const memberSessions = evidence.readData("account_sessions").filter((session) => memberAccounts.some((account) => account.id === session.accountId));
    expect(memberSessions.length === 0, `loading demo data signed ${memberSessions.length} demo members in`);
    expect(members.some((member) => member.membership === null), "some members should have no membership");
    expect(members.some((member) => member.membership?.plan === "monthly"), "some members should be monthly");
    expect(members.some((member) => member.membership?.plan === "annual"), "some members should be annual");
    const classTypeIds = new Set(classTypes.map((classType) => classType.id));
    expect(sessions.every((session) => classTypeIds.has(session.classTypeId)), "every session should use a stored class type");

    const now = Date.now();
    const HOUR = 3_600_000;
    const DAY = 24 * HOUR;
    const startOf = (session) => new Date(session.startsAt).getTime();
    const past = sessions.filter((session) => startOf(session) < now);
    const upcoming = sessions.filter((session) => startOf(session) > now);
    expect(past.length === 12, `expected a week of past sessions (12), stored ${past.length}`);
    expect(past.every((session) => startOf(session) > now - 8 * DAY), "past sessions should be from the last week");
    expect(upcoming.length === 25, `expected 25 upcoming sessions, stored ${upcoming.length}`);
    expect(upcoming.every((session) => startOf(session) < now + 15 * DAY), "upcoming sessions should be within the next 14 days");
    const timetable = new Set(["07:00", "09:00", "10:00", "10:30", "12:15", "18:00", "18:30", "19:00"]);
    const offTimetable = sessions.filter((session) => !timetable.has(clockTime(session.startsAt)));
    expect(offTimetable.length <= 1, `sessions should start at timetable times in the studio, these don't: ${offTimetable.map((session) => clockTime(session.startsAt)).join(", ")}`);
    const sessionById = new Map(sessions.map((session) => [session.id, session]));
    const booked = bookings.filter((booking) => booking.status === "booked");

    const upcomingCount = (member) => booked.filter((booking) => booking.memberId === member.id && startOf(sessionById.get(booking.sessionId)) > now).length;
    const withFewUpcoming = members.filter((member) => upcomingCount(member) >= 2);
    evidence.note("upcoming bookings per member", Object.fromEntries(members.map((member) => [member.name, upcomingCount(member)])));
    expect(withFewUpcoming.length >= 8, `most members should have a few upcoming bookings, only ${withFewUpcoming.length} have 2 or more`);
    const withPast = members.filter((member) => bookings.some((booking) => booking.memberId === member.id && startOf(sessionById.get(booking.sessionId)) < now));
    expect(withPast.length >= 6, `some members should have past bookings, only ${withPast.length} do`);
    expect(bookings.some((booking) => booking.status === "cancelled"), "some past bookings should be cancelled");
    expect(bookings.some((booking) => booking.status === "late-cancelled"), "some past bookings should be late-cancelled");

    for (const session of sessions) {
      const count = booked.filter((booking) => booking.sessionId === session.id).length;
      expect(count <= session.capacity, `session ${session.id} has ${count} booked over its capacity ${session.capacity}`);
    }
    const waiting = waitlist.filter((entry) => entry.status === "waiting");
    const fullSession = upcoming.find(
      (session) => booked.filter((booking) => booking.sessionId === session.id).length === session.capacity && waiting.some((entry) => entry.sessionId === session.id),
    );
    expect(fullSession !== undefined, "an upcoming session should be full with a waitlist");
    expect(
      waiting.every((entry) => {
        const session = sessionById.get(entry.sessionId);
        return booked.filter((booking) => booking.sessionId === session.id).length === session.capacity && !booked.some((booking) => booking.sessionId === session.id && booking.memberId === entry.memberId);
      }),
      "members should only wait for a full session they aren't booked into",
    );

    const today = studioDate(now);
    const coversDate = (member, date) => member.membership !== null && member.membership.startsOn <= date && (member.membership.lastDay === null || date <= member.membership.lastDay);
    const memberById = new Map(members.map((member) => [member.id, member]));
    for (const booking of bookings) {
      const date = studioDate(sessionById.get(booking.sessionId).startsAt);
      const member = memberById.get(booking.memberId);
      if (booking.entitlement.kind === "membership") {
        expect(coversDate(member, date), `${member.name} has a membership-paid booking on ${date}, outside their membership`);
      } else {
        expect(packs.some((pack) => pack.id === booking.entitlement.packId && pack.memberId === member.id), `${member.name} has a credit booking from a pack that isn't theirs`);
      }
    }
    for (const pack of packs) {
      const spent = bookings.filter((booking) => booking.entitlement.kind === "credit" && booking.entitlement.packId === pack.id && booking.status !== "cancelled").length;
      expect(pack.creditsUsed === spent, `pack ${pack.id} says ${pack.creditsUsed} credits used, its bookings used ${spent}`);
    }
    const withoutMembership = members.filter((member) => member.membership === null);
    expect(withoutMembership.every((member) => packs.some((pack) => pack.memberId === member.id)), "every member without a membership should have a class pack");
    const nearlyUsedUp = packs.find((pack) => pack.credits - pack.creditsUsed === 1);
    expect(nearlyUsedUp !== undefined, "one class pack should have exactly one credit left");

    const inSevenDays = studioDate(now + 7 * DAY);
    const ending = members.find((member) => member.membership?.lastDay !== null && member.membership?.lastDay !== undefined);
    expect(ending !== undefined && ending.membership.lastDay > today && ending.membership.lastDay <= inSevenDays, "one membership should have a last day within the next week");
    const insideCutoff = upcoming.find((session) => startOf(session) < now + 12 * HOUR && booked.some((booking) => booking.sessionId === session.id));
    expect(insideCutoff !== undefined, "a booked session should start within the next 12 hours");
    await evidence.step("stored-activity");

    const fullWaiting = waiting.filter((entry) => entry.sessionId === fullSession.id);
    const cardFor = (session) => page.getByTestId("schedule-session").filter({ has: page.locator(`time[datetime="${session.startsAt}"]`) });
    const portalMember = memberById.get(fullWaiting[0].memberId);
    await signOutIfSignedIn(page, baseUrl);
    await signIn(page, baseUrl, { email: portalMember.email, password: demoPassword });
    await page.getByText(`Signed in as ${portalMember.name}`).waitFor();
    evidence.note("signed in to the member portal with the demo password as", portalMember.email);
    await page.goto(`${baseUrl}/portal/schedule`);
    await page.getByRole("list", { name: "Upcoming sessions" }).waitFor();
    const fullCard = cardFor(fullSession);
    await fullCard.getByTestId("schedule-availability").filter({ hasText: `Full, ${fullWaiting.length} waiting` }).waitFor();
    await fullCard.getByTestId("schedule-your-place").filter({ hasText: "You're on the waitlist, position 1" }).waitFor();
    const soonCard = cardFor(insideCutoff);
    await soonCard.getByRole("heading", { name: "HIIT" }).waitFor();
    expect((await page.getByTestId("schedule-session").first().locator("time").getAttribute("datetime")) === insideCutoff.startsAt, "the soon HIIT session should head the member's schedule");
    const ownUpcoming = booked.filter((booking) => booking.memberId === portalMember.id && startOf(sessionById.get(booking.sessionId)) > Date.now());
    const shownBooked = await page.getByTestId("schedule-your-place").filter({ hasText: /^You're booked$/ }).count();
    evidence.note("portal member", { name: portalMember.name, storedUpcoming: ownUpcoming.length, shownBooked });
    expect(ownUpcoming.length > 0 && shownBooked === ownUpcoming.length, `${portalMember.name}'s schedule shows ${shownBooked} bookings, stored ${ownUpcoming.length}`);
    for (const booking of ownUpcoming) await cardFor(sessionById.get(booking.sessionId)).getByTestId("schedule-your-place").filter({ hasText: /^You're booked$/ }).waitFor();
    await evidence.step("member-portal-schedule");

    await page.goto(`${baseUrl}/members`);
    await page.getByTestId("members-count").filter({ hasText: `${members.length} members` }).waitFor();
    await page.getByTestId("member-status").filter({ hasText: /^Starts / }).first().waitFor();
    await evidence.step("members");

    await page.goto(`${baseUrl}/class-types`);
    const classTypeRows = await page.getByTestId("class-type-row").count();
    expect(classTypeRows === classTypes.length, `class types page shows ${classTypeRows} rows, stored ${classTypes.length}`);
    await evidence.step("class-types");

    await page.goto(`${baseUrl}/sessions`);
    await page.getByTestId("session-row").first().waitFor();
    const sessionRows = await page.getByTestId("session-row").count();
    expect(sessionRows === sessions.length, `sessions page shows ${sessionRows} rows, stored ${sessions.length}`);
    await evidence.step("sessions");

    await page.goto(`${baseUrl}/sessions/${fullSession.id}`);
    await page.getByRole("heading", { level: 2, name: "Bookings" }).waitFor();
    await page.getByTestId("booked-count").filter({ hasText: `${fullSession.capacity} of ${fullSession.capacity} booked` }).waitFor();
    const firstWaiting = memberById.get(waiting.find((entry) => entry.sessionId === fullSession.id).memberId);
    await page.getByTestId("waitlist-entry").filter({ hasText: `1. ${firstWaiting.name}` }).waitFor();
    await evidence.step("full-session-with-waitlist");
    const cancelled = memberById.get(booked.find((booking) => booking.sessionId === fullSession.id).memberId);
    await page.getByRole("form", { name: `Cancel ${cancelled.name}'s booking` }).getByRole("button", { name: "Cancel booking" }).click();
    await page
      .getByTestId("booking-row")
      .filter({ hasText: firstWaiting.name })
      .filter({ has: page.getByTestId("booking-status").filter({ hasText: /^Booked$/ }) })
      .waitFor({ timeout: 10_000 });
    await page.getByTestId("booked-count").filter({ hasText: `${fullSession.capacity} of ${fullSession.capacity} booked` }).waitFor();
    expect(
      evidence.readData("waitlist").find((entry) => entry.sessionId === fullSession.id && entry.memberId === firstWaiting.id)?.status === "promoted",
      `${firstWaiting.name} should be promoted when ${cancelled.name} cancels`,
    );
    await evidence.step("cancelling-promotes-from-waitlist");

    const nearlyUsedUpOwner = memberById.get(nearlyUsedUp.memberId);
    await page.goto(`${baseUrl}/members/${nearlyUsedUpOwner.id}`);
    await page.getByTestId("class-pack-remaining").filter({ hasText: `1 of ${nearlyUsedUp.credits}` }).waitFor();
    await evidence.step("nearly-used-up-pack");

    await page.goto(`${baseUrl}/members/${ending.id}`);
    await page.getByTestId("member-status").filter({ hasText: /^Active until / }).waitFor();
    await evidence.step("membership-with-last-day");

    await page.goto(baseUrl);
    await page.getByRole("heading", { level: 1, name: "Gym Management" }).waitFor();
    expect((await page.getByRole("form", { name: "Load demo data" }).count()) === 0, "the offer should go once the gym has data");
    expect((await page.getByTestId("demo-password").count()) === 0, "the demo password is shown only right after loading");
    await evidence.step("not-offered-once-loaded");
  },
};
