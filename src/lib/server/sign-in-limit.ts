import "server-only";
import { headers } from "next/headers";
import { clientFromForwardedFor, isSameAttempt, recentFailures, SignInFailure, signInFailure, signInLimitReached } from "@/lib/sign-in-limit";
import { type AccountKind, signInToAccount } from "./auth";
import { signInFailures } from "./schema";
import { collection, createStore } from "./store";

const FAILURES = collection(signInFailures, SignInFailure, {
  toRow: (failure: SignInFailure) => ({ id: failure.id, email: failure.email, client: failure.client, failedAt: new Date(failure.failedAt) }),
  fromRow: (row) => ({ id: row.id, email: row.email, client: row.client, failedAt: row.failedAt.toISOString() }),
});

const store = createStore([FAILURES]);

export type SignInOutcome = "signed-in" | "refused" | "limited";

export async function signInWithinLimits(kind: AccountKind, email: string, password: string, now: Date): Promise<SignInOutcome> {
  const attempt = { email, client: clientFromForwardedFor((await headers()).get("x-forwarded-for")) };
  return store.change(async (writer) => {
    const recent = recentFailures(await writer.read(FAILURES), now);
    if (signInLimitReached(recent, attempt)) {
      await writer.write(FAILURES, recent);
      return "limited";
    }
    if (await signInToAccount(kind, email, password)) {
      await writer.write(
        FAILURES,
        recent.filter((failure) => !isSameAttempt(failure, attempt)),
      );
      return "signed-in";
    }
    await writer.write(FAILURES, [...recent, signInFailure(attempt, now)]);
    return "refused";
  });
}
