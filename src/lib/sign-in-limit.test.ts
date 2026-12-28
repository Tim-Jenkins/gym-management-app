import { describe, expect, it } from "vitest";
import { clientFromForwardedFor, recentFailures, SIGN_IN_FAILURE_LIMITS, signInFailure, signInLimitReached, type SignInAttempt, UNKNOWN_CLIENT } from "./sign-in-limit";

const START = new Date("2026-12-28T09:00:00.000Z");

function minutesAfterStart(minutes: number): Date {
  return new Date(START.getTime() + minutes * 60_000);
}

function failures(attempt: SignInAttempt, count: number, at = START) {
  return Array.from({ length: count }, () => signInFailure(attempt, at));
}

const ADA_HERE = { email: "ada@example.com", client: "203.0.113.7" };
const ADA_ELSEWHERE = { email: "ada@example.com", client: "198.51.100.4" };

describe("the sign-in limit", () => {
  it("lets an email try again from a client until it has failed 5 times there", () => {
    expect(signInLimitReached(failures(ADA_HERE, SIGN_IN_FAILURE_LIMITS.forEmailFromOneClient - 1), ADA_HERE)).toBe(false);
    expect(signInLimitReached(failures(ADA_HERE, SIGN_IN_FAILURE_LIMITS.forEmailFromOneClient), ADA_HERE)).toBe(true);
  });

  it("doesn't hold back the same email from another client because of failures elsewhere", () => {
    expect(signInLimitReached(failures(ADA_HERE, SIGN_IN_FAILURE_LIMITS.forEmailFromOneClient), ADA_ELSEWHERE)).toBe(false);
  });

  it("holds back a client that has failed for many different emails", () => {
    const spread = Array.from({ length: SIGN_IN_FAILURE_LIMITS.fromOneClient }, (_, index) => signInFailure({ email: `person${String(index)}@example.com`, client: ADA_HERE.client }, START));
    expect(signInLimitReached(spread, { email: "someone-new@example.com", client: ADA_HERE.client })).toBe(true);
    expect(signInLimitReached(spread.slice(1), { email: "someone-new@example.com", client: ADA_HERE.client })).toBe(false);
  });

  it("holds back an email that has failed from many clients, whichever client tries next", () => {
    const spread = Array.from({ length: SIGN_IN_FAILURE_LIMITS.forEmail }, (_, index) => signInFailure({ email: ADA_HERE.email, client: `client-${String(index)}` }, START));
    expect(signInLimitReached(spread, ADA_ELSEWHERE)).toBe(true);
    expect(signInLimitReached(spread.slice(1), ADA_ELSEWHERE)).toBe(false);
  });

  it("forgets failures once they are 15 minutes old", () => {
    const five = failures(ADA_HERE, 5);
    expect(signInLimitReached(recentFailures(five, minutesAfterStart(14.9)), ADA_HERE)).toBe(true);
    expect(recentFailures(five, minutesAfterStart(15))).toEqual([]);
  });

  it("keeps the failures still inside the window when some have aged out", () => {
    const spread = [signInFailure(ADA_HERE, START), signInFailure(ADA_HERE, minutesAfterStart(10))];
    expect(recentFailures(spread, minutesAfterStart(20))).toEqual([spread[1]]);
  });
});

describe("the client a sign-in comes from", () => {
  it("is the first address in x-forwarded-for", () => {
    expect(clientFromForwardedFor("203.0.113.7, 10.0.0.1")).toBe("203.0.113.7");
    expect(clientFromForwardedFor(" 2001:db8::1 ")).toBe("2001:db8::1");
  });

  it("is one shared unknown client when the header is missing or empty", () => {
    expect(clientFromForwardedFor(null)).toBe(UNKNOWN_CLIENT);
    expect(clientFromForwardedFor(" , 10.0.0.1")).toBe(UNKNOWN_CLIENT);
  });

  it("is cut short when the header is unreasonably long", () => {
    expect(clientFromForwardedFor("x".repeat(500))).toHaveLength(64);
  });
});
