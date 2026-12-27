import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { isAPIError } from "better-auth/api";
import { parseSetCookieHeader, toCookieOptions } from "better-auth/cookies";
import { cookies, headers } from "next/headers";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "@/lib/account-password";
import { readAuthSecret, readEnv } from "./env";
import { accountCredentials, accounts, accountSessions, accountVerifications } from "./schema";
import { databaseJoiningChanges } from "./store";


function createAuth(secret: string) {
  return betterAuth({
    secret,
    database: drizzleAdapter(databaseJoiningChanges(), {
      provider: "pg",
      transaction: true,
      schema: { accounts, accountSessions, accountCredentials, accountVerifications },
    }),
    user: { modelName: "accounts" },
    session: { modelName: "accountSessions", fields: { userId: "accountId" } },
    account: { modelName: "accountCredentials", fields: { userId: "ownerId", accountId: "providerAccountId" } },
    verification: { modelName: "accountVerifications" },
    emailAndPassword: { enabled: true, minPasswordLength: MIN_PASSWORD_LENGTH, maxPasswordLength: MAX_PASSWORD_LENGTH },
    telemetry: { enabled: false },
  });
}

type Auth = ReturnType<typeof createAuth>;

let opened: { readonly key: string; readonly auth: Auth } | undefined;

function auth(): Auth {
  const secret = readAuthSecret();
  const key = `${readEnv().databaseUrl}\n${secret}`;
  if (opened?.key !== key) opened = { key, auth: createAuth(secret) };
  return opened.auth;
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
  try {
    const created = await auth().api.signUpEmail({ body: input, headers: await headers(), returnHeaders: true });
    return { ok: true, accountId: created.response.user.id, cookies: { setCookie: created.headers.get("set-cookie") } };
  } catch (error) {
    if (errorCode(error)?.startsWith("USER_ALREADY_EXISTS") === true) return { ok: false, reason: "duplicate" };
    throw error;
  }
}

export async function keepAccountCookies({ setCookie }: AccountCookies): Promise<void> {
  if (setCookie === null) return;
  const jar = await cookies();
  for (const [name, attributes] of parseSetCookieHeader(setCookie)) jar.set(name, attributes.value, toCookieOptions(attributes));
}

export async function signInToAccount(email: string, password: string): Promise<boolean> {
  try {
    const signedIn = await auth().api.signInEmail({ body: { email, password }, headers: await headers(), returnHeaders: true });
    await keepAccountCookies({ setCookie: signedIn.headers.get("set-cookie") });
    return true;
  } catch (error) {
    if (errorCode(error) === "INVALID_EMAIL_OR_PASSWORD") return false;
    throw error;
  }
}

export async function signOutOfAccount(): Promise<void> {
  const requestHeaders = await headers();
  const session = await auth().api.getSession({ headers: requestHeaders });
  if (session === null) return;
  const signedOut = await auth().api.signOut({ headers: requestHeaders, returnHeaders: true });
  await keepAccountCookies({ setCookie: signedOut.headers.get("set-cookie") });
}

export async function signedInAccountId(): Promise<string | undefined> {
  const session = await auth().api.getSession({ headers: await headers() });
  return session?.user.id;
}
