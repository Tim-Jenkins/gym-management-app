function expect(condition, message) {
  if (!condition) throw new Error(message);
}

export default {
  description: "Demo data: an empty gym offers it on the home page; loading it fills members, class types and future sessions, and the offer goes away.",
  covers: ["src/features/demo-data/", "src/app/page.tsx"],
  async run({ page, baseUrl, evidence }) {
    await page.goto(baseUrl);
    const form = page.getByRole("form", { name: "Load demo data" });
    await form.waitFor();
    expect(evidence.readData("members").length === 0, "run should start this journey with an empty gym");
    await evidence.step("offered-when-empty");

    await form.getByRole("button", { name: "Load demo data" }).click();
    await page.getByRole("status").filter({ hasText: /Loaded \d+ members, \d+ class types and \d+ sessions\./ }).waitFor({ timeout: 15_000 });
    await evidence.step("loaded");

    const members = evidence.readData("members");
    const classTypes = evidence.readData("class-types");
    const sessions = evidence.readData("sessions");
    evidence.note("stored", { members: members.length, classTypes: classTypes.length, sessions: sessions.length });
    expect(members.length >= 10, `expected at least 10 members, stored ${members.length}`);
    expect(classTypes.length >= 4, `expected at least 4 class types, stored ${classTypes.length}`);
    expect(sessions.length >= 15, `expected at least 15 sessions, stored ${sessions.length}`);
    expect(new Set(members.map((member) => member.email)).size === members.length, "member emails should be unique");
    expect(members.some((member) => member.membership === null), "some members should have no membership");
    expect(members.some((member) => member.membership?.plan === "monthly"), "some members should be monthly");
    expect(members.some((member) => member.membership?.plan === "annual"), "some members should be annual");
    const classTypeIds = new Set(classTypes.map((classType) => classType.id));
    expect(sessions.every((session) => classTypeIds.has(session.classTypeId)), "every session should use a stored class type");
    expect(sessions.every((session) => new Date(session.startsAt) > new Date()), "every session should start in the future");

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

    await page.goto(baseUrl);
    await page.getByRole("heading", { level: 1, name: "Gym Management" }).waitFor();
    expect((await page.getByRole("form", { name: "Load demo data" }).count()) === 0, "the offer should go once the gym has data");
    await evidence.step("not-offered-once-loaded");
  },
};
