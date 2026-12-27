"use client";

import { useActionState } from "react";
import type { StaffSignInResult } from "../model";
import { signInAsStaff } from "../server/actions";

const initial: StaffSignInResult = { status: "idle" };

export function StaffSignInForm() {
  const [result, formAction, pending] = useActionState(signInAsStaff, initial);

  return (
    <form action={formAction} aria-label="Staff sign in" noValidate>
      <label>
        Email
        <input name="email" type="email" autoComplete="username" defaultValue={result.status === "refused" ? result.enteredEmail : ""} aria-invalid={result.status === "refused"} />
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
