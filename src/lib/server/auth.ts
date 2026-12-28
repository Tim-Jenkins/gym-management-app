import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { isAPIError } from "better-auth/api";
import { parseSetCookieHeader, toCookieOptions } from "better-auth/cookies";
import { cookies, headers } from "next/headers";
import { z } from "zod";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "@/lib/account-password";
import { readAppUrl, readAuthSecret, readEnv } from "./env";
import { accountCredentials, accounts, accountSessions, accountVerifications } from "./schema";
import { changeTogether, databaseJoiningChanges } from "./store";


export type AccountKind = "member" | "staff";

const AccountKindSchema = z.enum(["member", "staff"]);

const COOKIE_PREFIX: Record<AccountKind, string> = { member: "better-auth", staff: "gym-staff" };

function createAuth(secret: string, baseURL: string, kind: AccountKind) {
  return betterAuth({
    secret,
    baseURL,
    database: drizzleAdapter(databaseJoiningChanges(), {
      provider: "pg",
      transaction: true,
      schema: { accounts, accountSessions, accountCredentials, accountVerifications },
    }),
    user: {
      modelName: "accounts",
      additionalFields: { kind: { type: "string", required: false, defaultValue: "member", input: false } },
    },
    session: { modelName: "accountSessions", fields: { userId: "accountId" } },
    account: { modelName: "accountCredentials", fields: { userId: "ownerId", accountId: "providerAccountId" } },
    verification: { modelName: "accountVerifications" },
    emailAndPassword: { enabled: true, minPasswordLength: MIN_PASSWORD_LENGTH, maxPasswordLength: MAX_PASSWORD_LENGTH },
    advanced: { cookiePrefix: COOKIE_PREFIX[kind] },
    telemetry: { enabled: false },
  });
}

type Auth = ReturnType<typeof createAuth>;

let opened: { readonly key: string; readonly byKind: Record<AccountKind, Auth> } | undefined;

function auth(kind: AccountKind): Auth {
  const secret = readAuthSecret();
  const baseURL = readAppUrl();
  const key = `${readEnv().databaseUrl}\n${secret}\n${baseURL}`;
  if (opened?.key !== key) opened = { key, byKind: { member: createAuth(secret, baseURL, "member"), staff: createAuth(secret, baseURL, "staff") } };
  return opened.byKind[kind];
}

function creatingAccount<R>(create: () => Promise<R>): Promise<R> {
  return changeTogether([accounts], create);
}

export type SignedInAccount = { readonly id: string; readonly name: string; readonly email: string };

function isKind(account: { readonly kind?: unknown }, kind: AccountKind): boolean {
  return AccountKindSchema.safeParse(account.kind).data === kind;
}

export type AccountCookies = { readonly setCookie: string | null };

function errorCode(error: unknown): string | undefined {
  return isAPIError(error) ? error.body?.code : undefined;
}

export async function createAccount(input: {
  readonly name: string;
  readonly email: string;
  readonly password: string;
}): Promise<{ readonly ok: true; readonly accountId: string; readonly cookies: AccountCookies } | { readonly ok: false; readonly reason: "duplicate" }> {
  const requestHeaders = await headers();
  return creatingAccount(async () => {
    try {
      const created = await auth("member").api.signUpEmail({ body: input, headers: requestHeaders, returnHeaders: true });
      return { ok: true, accountId: created.response.user.id, cookies: { setCookie: created.headers.get("set-cookie") } };
    } catch (error) {
      if (errorCode(error)?.startsWith("USER_ALREADY_EXISTS") === true) return { ok: false, reason: "duplicate" };
      throw error;
    }
  });
}

export async function keepAccountCookies({ setCookie }: AccountCookies): Promise<void> {
  if (setCookie === null) return;
  const jar = await cookies();
  for (const [name, attributes] of parseSetCookieHeader(setCookie)) jar.set(name, attributes.value, toCookieOptions(attributes));
}

export async function signInToAccount(kind: AccountKind, email: string, password: string): Promise<boolean> {
  try {
    const signedIn = await auth(kind).api.signInEmail({ body: { email, password }, headers: await headers(), returnHeaders: true });
    if (!isKind(signedIn.response.user, kind)) {
      await (await auth(kind).$context).internalAdapter.deleteSession(signedIn.response.token);
      return false;
    }
    await keepAccountCookies({ setCookie: signedIn.headers.get("set-cookie") });
    return true;
  } catch (error) {
    if (errorCode(error) === "INVALID_EMAIL_OR_PASSWORD") return false;
    throw error;
  }
}

export async function signOutOfAccount(kind: AccountKind): Promise<void> {
  const requestHeaders = await headers();
  const session = await auth(kind).api.getSession({ headers: requestHeaders });
  if (session === null) return;
  const signedOut = await auth(kind).api.signOut({ headers: requestHeaders, returnHeaders: true });
  await keepAccountCookies({ setCookie: signedOut.headers.get("set-cookie") });
}

export async function signedInAccount(kind: AccountKind): Promise<SignedInAccount | undefined> {
  const session = await auth(kind).api.getSession({ headers: await headers() });
  if (session === null || !isKind(session.user, kind)) return undefined;
  return { id: session.user.id, name: session.user.name, email: session.user.email };
}

export async function createAccountWithoutPassword(input: {
  readonly name: string;
  readonly email: string;
  readonly kind: AccountKind;
}): Promise<{ readonly ok: true; readonly accountId: string } | { readonly ok: false; readonly reason: "duplicate" }> {
  const { internalAdapter } = await auth(input.kind).$context;
  return creatingAccount(async () => {
    if ((await internalAdapter.findUserByEmail(input.email)) !== null) return { ok: false, reason: "duplicate" };
    const created = await internalAdapter.createUser({ name: input.name, email: input.email, emailVerified: false, kind: input.kind }, { method: "email-password" });
    return { ok: true, accountId: created.id };
  });
}

export async function setFirstPassword(accountId: string, password: string): Promise<void> {
  const context = await auth("staff").$context;
  await context.internalAdapter.linkAccount({ userId: accountId, providerId: "credential", accountId, password: await context.password.hash(password) });
}

export async function listAccounts(kind: AccountKind): Promise<SignedInAccount[]> {
  const { internalAdapter } = await auth(kind).$context;
  const found = await internalAdapter.listUsers(undefined, undefined, { field: "createdAt", direction: "asc" }, [{ field: "kind", value: kind }]);
  return found.map((account) => ({ id: account.id, name: account.name, email: account.email }));
}

export async function deleteAccount(accountId: string): Promise<void> {
  await (await auth("staff").$context).internalAdapter.deleteUser(accountId);
}

export type CreateMemberAccount = (input: {
  readonly name: string;
  readonly email: string;
}) => Promise<{ readonly ok: true; readonly accountId: string } | { readonly ok: false; readonly reason: "duplicate" }>;

export async function memberAccountsSharingPassword(password: string): Promise<CreateMemberAccount> {
  const context = await auth("member").$context;
  const hash = await context.password.hash(password);
  return ({ name, email }) =>
    creatingAccount(async () => {
      const normalizedEmail = email.toLowerCase();
      if ((await context.internalAdapter.findUserByEmail(normalizedEmail)) !== null) return { ok: false, reason: "duplicate" };
      const created = await context.internalAdapter.createUser({ name, email: normalizedEmail, emailVerified: false, kind: "member" }, { method: "email-password" });
      await context.internalAdapter.linkAccount({ userId: created.id, providerId: "credential", accountId: created.id, password: hash });
      return { ok: true, accountId: created.id };
    });
}
