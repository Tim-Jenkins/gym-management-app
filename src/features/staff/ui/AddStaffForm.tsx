"use client";

import { useActionState } from "react";
import type { AddStaffResult } from "../model";
import { submitNewStaffAccount } from "../server/actions";

const initial: AddStaffResult = { status: "idle" };

export function AddStaffForm() {
  const [result, formAction, pending] = useActionState(submitNewStaffAccount, initial);
  const fieldErrors = result.status === "invalid" ? result.fieldErrors : {};
  const entered = result.status === "invalid" || result.status === "duplicate" ? result.entered : { name: "", email: "" };

  return (
    <form action={formAction} aria-label="Add staff account" noValidate>
      <label>
        Name
        <input name="name" autoComplete="off" defaultValue={entered.name} aria-invalid={fieldErrors.name !== undefined} />
      </label>
      {fieldErrors.name !== undefined && <p role="alert">{fieldErrors.name}</p>}
      <label>
        Email
        <input name="email" type="email" autoComplete="off" defaultValue={entered.email} aria-invalid={fieldErrors.email !== undefined || result.status === "duplicate"} />
      </label>
      {fieldErrors.email !== undefined && <p role="alert">{fieldErrors.email}</p>}
      <button type="submit" disabled={pending}>
        {pending ? "Adding…" : "Add staff account"}
      </button>
      {result.status === "duplicate" && <p role="alert">{result.message}</p>}
      {result.status === "added" && (
        <div role="status">
          <p>
            Added {result.name}. Give them this setup link to set their password. It works once and expires {result.expires}. It won&apos;t be shown
            again.
          </p>
          <label>
            Setup link
            <input readOnly value={result.setupLink} />
          </label>
        </div>
      )}
    </form>
  );
}
