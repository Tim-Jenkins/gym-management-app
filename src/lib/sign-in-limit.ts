import { z } from "zod";

export const SIGN_IN_WINDOW_MINUTES = 15;

export const SIGN_IN_FAILURE_LIMITS = {
  forEmailFromOneClient: 5,
  fromOneClient: 20,
  forEmail: 50,
} as const;

export const SIGN_IN_LIMITED_MESSAGE = `Too many failed sign-ins. Wait ${String(SIGN_IN_WINDOW_MINUTES)} minutes, then try again.`;

export const UNKNOWN_CLIENT = "unknown";

const MAX_CLIENT_LENGTH = 64;

export const SignInFailure = z.object({
  id: z.uuid(),
  email: z.string().min(1),
  client: z.string().min(1),
  failedAt: z.iso.datetime(),
});
export type SignInFailure = z.infer<typeof SignInFailure>;

export type SignInAttempt = { readonly email: string; readonly client: string };

export function clientFromForwardedFor(forwardedFor: string | null): string {
  const first = forwardedFor?.split(",")[0]?.trim() ?? "";
  return first === "" ? UNKNOWN_CLIENT : first.slice(0, MAX_CLIENT_LENGTH);
}

export function recentFailures(failures: readonly SignInFailure[], now: Date): SignInFailure[] {
  const windowStart = now.getTime() - SIGN_IN_WINDOW_MINUTES * 60_000;
  return failures.filter((failure) => Date.parse(failure.failedAt) > windowStart);
}

export function isSameAttempt(failure: SignInFailure, attempt: SignInAttempt): boolean {
  return failure.email === attempt.email && failure.client === attempt.client;
}

export function signInLimitReached(recent: readonly SignInFailure[], attempt: SignInAttempt): boolean {
  const count = (matches: (failure: SignInFailure) => boolean) => recent.filter(matches).length;
  return (
    count((failure) => isSameAttempt(failure, attempt)) >= SIGN_IN_FAILURE_LIMITS.forEmailFromOneClient ||
    count((failure) => failure.client === attempt.client) >= SIGN_IN_FAILURE_LIMITS.fromOneClient ||
    count((failure) => failure.email === attempt.email) >= SIGN_IN_FAILURE_LIMITS.forEmail
  );
}

export function signInFailure(attempt: SignInAttempt, now: Date): SignInFailure {
  return SignInFailure.parse({ id: crypto.randomUUID(), email: attempt.email, client: attempt.client, failedAt: now.toISOString() });
}
