"use client";

import { useActionState } from "react";
import type { SignInResult } from "../model";
import { signIn } from "../server/actions";

const initial: SignInResult = { status: "idle" };

export function SignInForm() {
  const [result, formAction, pending] = useActionState(signIn, initial);

  return (
    <form action={formAction} aria-label="Sign in" className="account-form" noValidate>
      <label>
        Email
        <input name="email" type="email" autoComplete="email" defaultValue={result.status === "refused" ? result.enteredEmail : ""} aria-invalid={result.status === "refused"} />
      </label>
      <label>
        Password
        <input name="password" type="password" autoComplete="current-password" aria-invalid={result.status === "refused"} />
      </label>
      <button type="submit" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
      {result.status === "refused" && <p role="alert">{result.message}</p>}
    </form>
  );
}
