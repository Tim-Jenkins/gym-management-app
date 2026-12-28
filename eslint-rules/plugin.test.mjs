import path from "node:path";
import { describe, it } from "node:test";
import { RuleTester } from "eslint";
import tseslint from "typescript-eslint";
import plugin from "./plugin.mjs";

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

const at = (file) => path.join(process.cwd(), file);

tester.run("feature-boundaries", plugin.rules["feature-boundaries"], {
  valid: [
    { filename: at("src/app/members/page.tsx"), code: 'import { MembersPage } from "@/features/members";' },
    { filename: at("src/features/billing/ui/Invoice.tsx"), code: 'import type { Member } from "@/features/members";' },
    { filename: at("src/features/members/ui/List.tsx"), code: 'import { Member } from "../model";' },
  ],
  invalid: [
    {
      filename: at("src/features/billing/ui/Invoice.tsx"),
      code: 'import { listMembers } from "@/features/members/server/repository";',
      errors: [{ messageId: "internals" }],
    },
    {
      filename: at("src/features/billing/ui/Invoice.tsx"),
      code: 'import { Member } from "../../members/model";',
      errors: [{ messageId: "internals" }],
    },
    {
      filename: at("src/app/members/page.tsx"),
      code: 'export { MemberList } from "@/features/members/ui/MemberList";',
      errors: [{ messageId: "internals" }],
    },
    {
      filename: at("src/features/members/MembersPage.tsx"),
      code: 'import layout from "@/app/layout";',
      errors: [{ messageId: "appImport" }],
    },
  ],
});

tester.run("client-server-boundary", plugin.rules["client-server-boundary"], {
  valid: [
    { filename: at("src/features/members/ui/Form.tsx"), code: '"use client";\nimport { submitNewMember } from "../server/actions";' },
    { filename: at("src/features/members/MembersPage.tsx"), code: 'import { listMembers } from "./server/repository";' },
  ],
  invalid: [
    {
      filename: at("src/features/members/ui/Form.tsx"),
      code: '"use client";\nimport { listMembers } from "../server/repository";',
      errors: [{ messageId: "serverImport" }],
    },
    {
      filename: at("src/features/members/ui/Form.tsx"),
      code: '"use client";\nimport { readFile } from "node:fs/promises";',
      errors: [{ messageId: "serverImport" }],
    },
  ],
});

tester.run("server-files-marked", plugin.rules["server-files-marked"], {
  valid: [
    { filename: at("src/features/members/server/repository.ts"), code: 'import "server-only";\nexport const x = 1;' },
    { filename: at("src/features/members/server/actions.ts"), code: '"use server";\nexport async function a() {}' },
    { filename: at("src/features/members/model.ts"), code: "export const x = 1;" },
  ],
  invalid: [
    { filename: at("src/features/members/server/repository.ts"), code: "export const x = 1;", errors: [{ messageId: "unmarked" }] },
  ],
});

tester.run("data-access-in-server", plugin.rules["data-access-in-server"], {
  valid: [
    { filename: at("src/features/members/server/repository.ts"), code: 'import { readFile } from "node:fs/promises";' },
    { filename: at("src/lib/server/json-store.ts"), code: 'import fs from "fs";' },
  ],
  invalid: [
    { filename: at("src/features/members/MembersPage.tsx"), code: 'import { readFile } from "node:fs/promises";', errors: [{ messageId: "outsideServer" }] },
    { filename: at("src/features/members/model.ts"), code: 'import path from "path";', errors: [{ messageId: "outsideServer" }] },
  ],
});

tester.run("no-use-effect", plugin.rules["no-use-effect"], {
  valid: [
    { filename: at("src/features/members/ui/Form.tsx"), code: 'import { useActionState } from "react";' },
    { filename: at("src/lib/hooks/useClock.ts"), code: 'import { useEffect } from "react";' },
  ],
  invalid: [
    { filename: at("src/features/members/ui/Form.tsx"), code: 'import { useEffect } from "react";', errors: [{ messageId: "effect" }] },
    { filename: at("src/app/page.tsx"), code: 'import React from "react";\nReact.useLayoutEffect(() => {});', errors: [{ messageId: "effect" }] },
  ],
});

tester.run("no-imperative-timers", plugin.rules["no-imperative-timers"], {
  valid: [
    { filename: at("src/features/members/server/sync.ts"), code: "setTimeout(() => {}, 10);" },
    { filename: at("src/features/members/ui/Form.tsx"), code: "const delay = 10;" },
  ],
  invalid: [
    { filename: at("src/features/members/ui/Form.tsx"), code: "setTimeout(() => {}, 0);", errors: [{ messageId: "timer" }] },
    { filename: at("src/app/page.tsx"), code: "window.requestAnimationFrame(() => {});", errors: [{ messageId: "timer" }] },
  ],
});

tester.run("no-comments", plugin.rules["no-comments"], {
  valid: [
    { filename: at("src/features/members/model.ts"), code: "export const x = 1;" },
    { filename: at("src/features/members/model.ts"), code: "// eslint-disable-next-line no-console -- startup banner\nconsole.log(1);" },
  ],
  invalid: [
    { filename: at("src/features/members/model.ts"), code: "// workaround: retry because the store is flaky\nexport const x = 1;", errors: [{ messageId: "comment" }] },
    { filename: at("src/features/members/ui/A.tsx"), code: "/* TODO */ export const x = 1;", errors: [{ messageId: "comment" }] },
  ],
});

tester.run("member-portal-no-staff-ui", plugin.rules["member-portal-no-staff-ui"], {
  valid: [
    { filename: at("src/features/member-portal/server/actions.ts"), code: 'import { getMember, MemberId } from "@/features/members";' },
    { filename: at("src/features/member-portal/PortalHomePage.tsx"), code: 'import type { Member } from "@/features/members";' },
    { filename: at("src/features/member-portal/PortalHomePage.tsx"), code: 'import { type Member, listMembers } from "@/features/members";' },
    { filename: at("src/features/member-portal/index.ts"), code: 'export { SignInPage } from "./SignInPage";' },
    { filename: at("src/app/(member-portal)/portal/page.tsx"), code: 'import { SignInPage } from "@/features/member-portal";' },
    { filename: at("src/app/(staff-portal)/members/page.tsx"), code: 'import { MembersPage } from "@/features/members";' },
    { filename: at("src/features/class-packs/ClassPacksSection.tsx"), code: 'import { MemberPage } from "@/features/members";' },
  ],
  invalid: [
    {
      filename: at("src/features/member-portal/PortalHomePage.tsx"),
      code: 'import { listMembers, MembersPage } from "@/features/members";',
      errors: [{ messageId: "staffComponent", data: { name: "MembersPage", feature: "members" } }],
    },
    {
      filename: at("src/app/(member-portal)/portal/page.tsx"),
      code: 'import { MemberPage as Page } from "@/features/members";\nexport default Page;',
      errors: [{ messageId: "staffComponent" }],
    },
    {
      filename: at("src/features/member-portal/index.ts"),
      code: 'export { MembersPage } from "@/features/members";',
      errors: [{ messageId: "staffComponent" }],
    },
    {
      filename: at("src/features/member-portal/PortalHomePage.tsx"),
      code: 'import * as members from "@/features/members";',
      errors: [{ messageId: "staffComponent", data: { name: "* as members", feature: "members" } }],
    },
    {
      filename: at("src/features/member-portal/index.ts"),
      code: 'export * from "@/features/members";',
      errors: [{ messageId: "staffComponent" }],
    },
    {
      filename: at("src/app/(member-portal)/portal/layout.tsx"),
      code: 'import StaffLayout from "@/app/(staff-portal)/layout";',
      errors: [{ messageId: "staffRoute" }],
    },
    {
      filename: at("src/app/(member-portal)/portal/page.tsx"),
      code: 'import StaffHome from "../../(staff-portal)/page";',
      errors: [{ messageId: "staffRoute" }],
    },
  ],
});

const scheduleChoiceForm = at("src/features/member-portal/ui/ScheduleChoiceForm.tsx");

tester.run("no-bound-server-action", plugin.rules["no-bound-server-action"], {
  valid: [
    {
      filename: scheduleChoiceForm,
      code: '"use client";\nimport { useActionState } from "react";\nimport { submitScheduleChoice } from "../server/actions";\nconst [result, formAction] = useActionState(submitScheduleChoice, initial);',
    },
    {
      filename: scheduleChoiceForm,
      code: '"use client";\nimport { formatDate } from "@/features/members";\nimport { label } from "../model";\nconst a = formatDate.bind(null, "en-GB");\nconst b = label.bind(null, 1);',
    },
    {
      filename: scheduleChoiceForm,
      code: '"use client";\nimport { listBookings } from "@/features/bookings";\nconst a = listBookings.bind(null);',
    },
    {
      filename: scheduleChoiceForm,
      code: '"use client";\nfunction onPick(id) {}\nconst handler = onPick.bind(null, "s1");',
    },
    {
      filename: at("src/features/member-portal/SchedulePage.tsx"),
      code: 'import { submitScheduleChoice } from "./server/actions";\nconst action = submitScheduleChoice.bind(null, "s1");',
    },
    {
      filename: scheduleChoiceForm,
      code: '"use client";\nimport type { submitScheduleChoice } from "../server/actions";\ntype A = typeof submitScheduleChoice;',
    },
  ],
  invalid: [
    {
      filename: scheduleChoiceForm,
      code: '"use client";\n\nimport { useActionState } from "react";\nimport type { MemberPlace } from "@/features/bookings";\nimport type { ScheduleChoiceResult } from "../model";\nimport { submitScheduleChoice } from "../server/actions";\n\nconst initial: ScheduleChoiceResult = { status: "idle" };\n\nexport function ScheduleChoiceForm({ sessionId }: { readonly sessionId: string }) {\n  const [result, formAction, pending] = useActionState(submitScheduleChoice.bind(null, sessionId), initial);\n  return null;\n}',
      errors: [{ messageId: "bound", data: { name: "submitScheduleChoice" } }],
    },
    {
      filename: at("src/features/members/ui/SwitchPlanForm.tsx"),
      code: '"use client";\nimport { submitPlanSwitch as switchPlan } from "../server/actions";\nconst action = switchPlan.bind(null, memberId, to);',
      errors: [{ messageId: "bound", data: { name: "switchPlan" } }],
    },
    {
      filename: at("src/features/staff/ui/SetupPasswordForm.tsx"),
      code: '"use client";\nimport { setUpStaffPassword } from "@/features/staff/server/actions";\nconst action = setUpStaffPassword["bind"](null, token);',
      errors: [{ messageId: "bound", data: { name: "setUpStaffPassword" } }],
    },
    {
      filename: at("src/features/sessions/ui/EditSessionForm.tsx"),
      code: '"use client";\nimport { submitSessionChanges } from "@/features/bookings";\nconst action = submitSessionChanges.bind(null, sessionId);',
      errors: [{ messageId: "bound", data: { name: "submitSessionChanges" } }],
    },
    {
      filename: at("src/features/sessions/ui/EditSessionForm.tsx"),
      code: '"use client";\nimport { submitSessionChanges as save } from "@/features/bookings/index";\nconst action = save.bind(null, sessionId);',
      errors: [{ messageId: "bound", data: { name: "save" } }],
    },
    {
      filename: at("src/features/bookings/ui/BookMemberForm.tsx"),
      code: '"use client";\nimport * as actions from "../server/actions";\nconst action = actions.submitBooking.bind(null, sessionId);',
      errors: [{ messageId: "bound", data: { name: "actions.submitBooking" } }],
    },
  ],
});
