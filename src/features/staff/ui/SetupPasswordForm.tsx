"use client";

import { useActionState } from "react";
import { type SetupPasswordResult, STAFF_SIGN_IN_PATH } from "../model";
import { setUpStaffPassword } from "../server/actions";

const initial: SetupPasswordResult = { status: "idle" };

export function SetupPasswordForm({ token, email }: { readonly token: string; readonly email: string }) {
  const [result, formAction, pending] = useActionState(setUpStaffPassword.bind(null, token), initial);

  if (result.status === "done") {
    return (
      <p role="status">
        Your password is set. <a href={STAFF_SIGN_IN_PATH}>Sign in</a> with {email} and your new password.
      </p>
    );
  }
  if (result.status === "unusable") return <p role="alert">{result.message}</p>;
  return (
    <form action={formAction} aria-label="Set your password" noValidate>
      <input type="hidden" name="username" autoComplete="username" value={email} readOnly />
      <label>
        New password
        <input name="password" type="password" autoComplete="new-password" aria-invalid={result.status === "invalid"} />
      </label>
      {result.status === "invalid" && <p role="alert">{result.message}</p>}
      <button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Set password"}
      </button>
    </form>
  );
}
