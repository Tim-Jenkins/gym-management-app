function expect(condition, message) {
  if (!condition) throw new Error(message);
}

export default {
  description: "Demo data: an empty gym offers it on the home page; two tabs pressing it at once load it exactly once (the other is refused); it fills members, class types and two weeks of sessions, and the offer goes away.",
  covers: ["src/features/demo-data/", "src/app/(staff-portal)/page.tsx"],
  async run({ page, baseUrl, evidence }) {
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
    const loadedMessage = "Loaded 12 members, 5 class types and 24 sessions.";
    const refusedMessage = "The gym already has data, so demo data wasn't loaded.";
    const outcomes = [];
    for (const tab of [page, otherTab]) {
      const loaded = tab.getByRole("status").filter({ hasText: loadedMessage });
      const refused = tab.getByRole("alert").filter({ hasText: refusedMessage });
      await loaded.or(refused).waitFor({ timeout: 15_000 });
      outcomes.push((await loaded.count()) > 0 ? "loaded" : "refused");
    }
    evidence.note("outcomes", outcomes);
    expect(outcomes.filter((outcome) => outcome === "loaded").length === 1, `exactly one tab should load, got ${outcomes.join(", ")}`);
    await otherTab.close();
    await evidence.step("loaded");

    const members = evidence.readData("members");
    const classTypes = evidence.readData("class-types");
    const sessions = evidence.readData("sessions");
    evidence.note("stored", { members: members.length, classTypes: classTypes.length, sessions: sessions.length });
    expect(members.length === 12, `expected 12 members, stored ${members.length}`);
    expect(classTypes.length === 5, `expected 5 class types, stored ${classTypes.length}`);
    expect(sessions.length === 24, `expected 24 sessions, stored ${sessions.length}`);
    expect(new Set(members.map((member) => member.email)).size === members.length, "member emails should be unique");
    expect(members.some((member) => member.membership === null), "some members should have no membership");
    expect(members.some((member) => member.membership?.plan === "monthly"), "some members should be monthly");
    expect(members.some((member) => member.membership?.plan === "annual"), "some members should be annual");
    const classTypeIds = new Set(classTypes.map((classType) => classType.id));
    expect(sessions.every((session) => classTypeIds.has(session.classTypeId)), "every session should use a stored class type");
    const now = new Date();
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const afterLastDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 15);
    expect(
      sessions.every((session) => new Date(session.startsAt) >= tomorrow && new Date(session.startsAt) < afterLastDay),
      "every session should start between tomorrow and 14 days from now",
    );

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
