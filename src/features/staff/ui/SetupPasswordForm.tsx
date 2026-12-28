"use client";

import { useActionState } from "react";
import { SETUP_LINK_UNUSABLE_MESSAGE, type SetupPasswordResult, STAFF_SIGN_IN_PATH, type StaffAccount } from "../model";
import { setUpStaffPassword } from "../server/actions";

const initial: SetupPasswordResult = { status: "idle" };

export function SetupPasswordForm({ token, account }: { readonly token: string; readonly account: StaffAccount | null }) {
  const [result, formAction, pending] = useActionState(setUpStaffPassword, initial);

  if (result.status === "done") {
    return (
      <p role="status">
        Your password is set. <a href={STAFF_SIGN_IN_PATH}>Sign in</a> with your email and new password.
      </p>
    );
  }
  if (result.status === "unusable") return <p role="alert">{result.message}</p>;
  if (account === null) return <p role="alert">{SETUP_LINK_UNUSABLE_MESSAGE}</p>;
  return (
    <>
      <p>
        Welcome, {account.name}. Choose a password for {account.email}.
      </p>
      <form action={formAction} aria-label="Set your password" noValidate>
      <input type="hidden" name="token" value={token} />
        <input type="hidden" name="username" autoComplete="username" value={account.email} readOnly />
        <label>
          New password
          <input name="password" type="password" autoComplete="new-password" aria-invalid={result.status === "invalid"} />
        </label>
        {result.status === "invalid" && <p role="alert">{result.message}</p>}
        <button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Set password"}
        </button>
      </form>
    </>
  );
}
