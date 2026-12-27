import "server-only";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { setUpTestDatabase } from "./test-database";

const request = vi.hoisted(() => ({ cookie: "", set: new Map<string, string>() }));

vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers(request.cookie === "" ? {} : { cookie: request.cookie })),
  cookies: () =>
    Promise.resolve({
      set: (name: string, value: string) => {
        request.set.set(name, value);
      },
    }),
}));

setUpTestDatabase();

beforeAll(() => {
  vi.stubEnv("BETTER_AUTH_SECRET", "a-test-secret-that-is-at-least-32-characters");
  vi.stubEnv("STUDIO_TIME_ZONE", "Australia/Melbourne");
});

beforeEach(() => {
  request.cookie = "";
  request.set.clear();
});

const SRC = path.resolve(import.meta.dirname, "../..");
const STAFF_PORTAL = path.join(SRC, "app/(staff-portal)");
const MEMBER_COOKIE = "better-auth.session_token";
const STAFF_COOKIE = "gym-staff.session_token";

const PUBLIC_STAFF_ROUTES = new Set(["layout.tsx", "sign-in/page.tsx", "setup/[token]/page.tsx"]);
const PUBLIC_STAFF_ACTIONS = new Set(["signInAsStaff", "signOutAsStaff", "setUpStaffPassword"]);
const PUBLIC_MEMBER_ACTIONS = new Set(["signUp", "signIn", "signOut"]);

function routeFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && /^(page|layout)\.tsx$/.test(entry.name))
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)))
    .sort();
}

function actionModules(): { readonly feature: string; readonly file: string }[] {
  const features = path.join(SRC, "features");
  return readdirSync(features)
    .map((feature) => ({ feature, file: path.join(features, feature, "server/actions.ts") }))
    .filter(({ file }) => existsSync(file));
}

const Callable = z.custom<(...args: unknown[]) => unknown>((value) => typeof value === "function");

async function exportedFunctions(file: string): Promise<[string, (...args: unknown[]) => unknown][]> {
  const loaded = z.record(z.string(), z.unknown()).parse(await import(file));
  return Object.entries(loaded).flatMap(([name, value]) => {
    const parsed = Callable.safeParse(value);
    return parsed.success ? [[name, parsed.data]] : [];
  });
}

const RedirectError = z.object({ digest: z.string().startsWith("NEXT_REDIRECT;") });

async function redirectedTo(run: () => unknown): Promise<string | undefined> {
  try {
    await run();
    return undefined;
  } catch (error) {
    const redirect = RedirectError.safeParse(error);
    if (!redirect.success) throw error;
    return redirect.data.digest.split(";")[2];
  }
}

const ANY_ARGUMENTS = [crypto.randomUUID(), { status: "idle" }, new FormData()];

function setCookieValue(setCookie: string | null, name: string): string {
  const value = setCookie?.split(/,(?=\s*[\w.-]+=)/).find((cookie) => cookie.trim().startsWith(`${name}=`))?.trim().slice(name.length + 1).split(";")[0];
  if (value === undefined) throw new Error(`no ${name} cookie was set`);
  return value;
}

async function memberSessionToken(): Promise<string> {
  const { createAccount } = await import("./auth");
  const created = await createAccount({ name: "Mo Member", email: "mo@example.com", password: "member-password" });
  if (!created.ok) throw new Error("could not sign up a member");
  return setCookieValue(created.cookies.setCookie, MEMBER_COOKIE);
}

async function staffSessionToken(): Promise<string> {
  const { createStaffAccount, setPasswordWithSetupLink } = await import("@/features/staff");
  const { signInToAccount } = await import("./auth");
  const created = await createStaffAccount({ name: "Sam Staff", email: "sam@example.com" }, new Date());
  if (!created.ok) throw new Error("could not create a staff account");
  await setPasswordWithSetupLink(created.token, "staff-password", new Date());
  expect(await signInToAccount("staff", "sam@example.com", "staff-password")).toBe(true);
  const token = request.set.get(STAFF_COOKIE);
  if (token === undefined) throw new Error("signing in as staff set no cookie");
  return token;
}

function presentEverywhere(token: string): string {
  return `${MEMBER_COOKIE}=${token}; ${STAFF_COOKIE}=${token}`;
}

describe("the staff portal", () => {
  const routes = routeFiles(STAFF_PORTAL).filter((route) => !PUBLIC_STAFF_ROUTES.has(route));
  const visitors = [
    { who: "someone signed out", cookie: () => Promise.resolve("") },
    { who: "a member, even with their session in the staff cookie", cookie: async () => presentEverywhere(await memberSessionToken()) },
  ];

  it("has staff routes to check", () => {
    expect(routes).toEqual(expect.arrayContaining(["(signed-in)/layout.tsx", "(signed-in)/page.tsx", "(signed-in)/members/[id]/page.tsx", "(signed-in)/staff/page.tsx"]));
  });

  it.each(visitors)("sends $who to sign in from every staff page and layout", async ({ cookie }) => {
    request.cookie = await cookie();
    for (const route of routes) {
      const render = z.object({ default: Callable }).parse(await import(path.join(STAFF_PORTAL, route))).default;
      const props = { params: Promise.resolve({ id: crypto.randomUUID() }), children: null };
      expect({ route, redirect: await redirectedTo(() => render(props)) }).toEqual({ route, redirect: "/sign-in" });
    }
  });

  it.each(visitors)("refuses every staff server action from $who", async ({ cookie }) => {
    request.cookie = await cookie();
    const checked: string[] = [];
    for (const { feature, file } of actionModules().filter(({ feature }) => feature !== "member-portal")) {
      for (const [name, action] of await exportedFunctions(file)) {
        if (feature === "staff" && PUBLIC_STAFF_ACTIONS.has(name)) continue;
        checked.push(name);
        expect({ action: `${feature}/${name}`, redirect: await redirectedTo(() => action(...ANY_ARGUMENTS)) }).toEqual({ action: `${feature}/${name}`, redirect: "/sign-in" });
      }
    }
    expect(checked).toEqual(expect.arrayContaining(["submitNewClassType", "submitLoadDemoData", "submitNewStaffAccount", "submitStaffRemoval"]));
  });

  it("lets a signed-in staff account through", async () => {
    request.cookie = `${STAFF_COOKIE}=${await staffSessionToken()}`;
    const actions = new Map(await exportedFunctions(path.join(SRC, "features/class-types/server/actions.ts")));
    expect(await actions.get("submitNewClassType")?.({ status: "idle" }, new FormData())).toMatchObject({ status: "invalid" });
  });
});

describe("the member portal", () => {
  it("refuses every member action from a staff account, even with its session in the member cookie", async () => {
    request.cookie = presentEverywhere(await staffSessionToken());
    const file = path.join(SRC, "features/member-portal/server/actions.ts");
    for (const [name, action] of await exportedFunctions(file)) {
      if (PUBLIC_MEMBER_ACTIONS.has(name)) continue;
      expect({ action: name, redirect: await redirectedTo(() => action(...ANY_ARGUMENTS)) }).toEqual({ action: name, redirect: "/portal" });
    }
  });

  it("won't sign a staff account in as a member, or a member in as staff", async () => {
    await memberSessionToken();
    await staffSessionToken();
    request.set.clear();
    const { signInToAccount } = await import("./auth");
    expect(await signInToAccount("member", "sam@example.com", "staff-password")).toBe(false);
    expect(await signInToAccount("staff", "mo@example.com", "member-password")).toBe(false);
    expect([...request.set.keys()]).toEqual([]);
  });
});
