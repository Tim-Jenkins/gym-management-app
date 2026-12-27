"use client";

import { useActionState } from "react";
import type { SignUpResult } from "../model";
import { signUp } from "../server/actions";

const initial: SignUpResult = { status: "idle" };

export function SignUpForm() {
  const [result, formAction, pending] = useActionState(signUp, initial);
  const fieldErrors = result.status === "invalid" ? result.fieldErrors : {};
  const entered = result.status === "idle" ? { name: "", email: "" } : result.entered;

  return (
    <form action={formAction} aria-label="Sign up" className="account-form" noValidate>
      <label>
        Name
        <input name="name" autoComplete="name" defaultValue={entered.name} aria-invalid={fieldErrors.name !== undefined} />
      </label>
      {fieldErrors.name !== undefined && <p role="alert">{fieldErrors.name}</p>}
      <label>
        Email
        <input name="email" type="email" autoComplete="email" defaultValue={entered.email} aria-invalid={fieldErrors.email !== undefined || result.status === "duplicate"} />
      </label>
      {fieldErrors.email !== undefined && <p role="alert">{fieldErrors.email}</p>}
      <label>
        Password
        <input name="password" type="password" autoComplete="new-password" aria-invalid={fieldErrors.password !== undefined} />
      </label>
      {fieldErrors.password !== undefined && <p role="alert">{fieldErrors.password}</p>}
      <button type="submit" disabled={pending}>
        {pending ? "Signing up…" : "Sign up"}
      </button>
      {result.status === "duplicate" && <p role="alert">{result.message}</p>}
    </form>
  );
}
