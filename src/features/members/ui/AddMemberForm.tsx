"use client";

import { useActionState } from "react";
import type { AddMemberResult } from "../model";
import { submitNewMember } from "../server/actions";

const initial: AddMemberResult = { status: "idle" };

export function AddMemberForm({ today }: { readonly today: string }) {
  const [result, formAction, pending] = useActionState(submitNewMember, initial);
  const fieldErrors = result.status === "invalid" ? result.fieldErrors : {};

  return (
    <form action={formAction} aria-label="Add member" noValidate>
      <label>
        Name
        <input name="name" autoComplete="name" aria-invalid={fieldErrors.name !== undefined} />
      </label>
      {fieldErrors.name !== undefined && <p role="alert">{fieldErrors.name}</p>}
      <label>
        Email
        <input name="email" type="email" autoComplete="email" aria-invalid={fieldErrors.email !== undefined} />
      </label>
      {fieldErrors.email !== undefined && <p role="alert">{fieldErrors.email}</p>}
      <label>
        Membership
        <select name="plan" defaultValue="monthly">
          <option value="none">No membership</option>
          <option value="monthly">Monthly</option>
          <option value="annual">Annual</option>
        </select>
      </label>
      {fieldErrors.plan !== undefined && <p role="alert">{fieldErrors.plan}</p>}
      <label>
        Start date
        <input name="startsOn" type="date" defaultValue={today} aria-invalid={fieldErrors.startsOn !== undefined} />
      </label>
      {fieldErrors.startsOn !== undefined && <p role="alert">{fieldErrors.startsOn}</p>}
      <button type="submit" disabled={pending}>
        {pending ? "Adding…" : "Add member"}
      </button>
      {result.status === "added" && <p role="status">Added {result.member.name}.</p>}
      {result.status === "duplicate" && <p role="alert">{result.email} is already a member.</p>}
    </form>
  );
}
