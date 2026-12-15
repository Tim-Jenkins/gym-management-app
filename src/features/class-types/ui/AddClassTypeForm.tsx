"use client";

import { useActionState } from "react";
import type { AddClassTypeResult } from "../model";
import { submitNewClassType } from "../server/actions";

const initial: AddClassTypeResult = { status: "idle" };

export function AddClassTypeForm() {
  const [result, formAction, pending] = useActionState(submitNewClassType, initial);
  const fieldErrors = result.status === "invalid" ? result.fieldErrors : {};

  return (
    <form action={formAction} aria-label="Add class type" noValidate>
      <label>
        Name
        <input name="name" autoComplete="off" aria-invalid={fieldErrors.name !== undefined} />
      </label>
      {fieldErrors.name !== undefined && <p role="alert">{fieldErrors.name}</p>}
      <label>
        Default duration (minutes)
        <input
          name="defaultDurationMinutes"
          inputMode="numeric"
          autoComplete="off"
          aria-invalid={fieldErrors.defaultDurationMinutes !== undefined}
        />
      </label>
      {fieldErrors.defaultDurationMinutes !== undefined && <p role="alert">{fieldErrors.defaultDurationMinutes}</p>}
      <label>
        Default capacity
        <input name="defaultCapacity" inputMode="numeric" autoComplete="off" aria-invalid={fieldErrors.defaultCapacity !== undefined} />
      </label>
      {fieldErrors.defaultCapacity !== undefined && <p role="alert">{fieldErrors.defaultCapacity}</p>}
      <button type="submit" disabled={pending}>
        {pending ? "Adding…" : "Add class type"}
      </button>
      {result.status === "added" && <p role="status">Added {result.classType.name}.</p>}
      {result.status === "duplicate" && <p role="alert">A class type called &quot;{result.existingName}&quot; already exists.</p>}
    </form>
  );
}
