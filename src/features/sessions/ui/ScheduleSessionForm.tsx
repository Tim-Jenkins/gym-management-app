"use client";

import { useActionState, useState } from "react";
import type { ScheduleSessionResult } from "../model";
import { submitNewSession } from "../server/actions";

const initial: ScheduleSessionResult = { status: "idle" };

export type ClassTypeChoice = { readonly id: string; readonly name: string; readonly defaultCapacity: number };

export function ScheduleSessionForm({ classTypes }: { readonly classTypes: readonly ClassTypeChoice[] }) {
  const [result, formAction, pending] = useActionState(submitNewSession, initial);
  const [classTypeId, setClassTypeId] = useState("");
  const chosen = classTypes.find((classType) => classType.id === classTypeId);
  const fieldErrors = result.status === "invalid" ? result.fieldErrors : {};

  return (
    <form action={formAction} aria-label="Schedule session" noValidate>
      <label>
        Class type
        <select
          name="classTypeId"
          value={classTypeId}
          onChange={(event) => {
            setClassTypeId(event.target.value);
          }}
          aria-invalid={fieldErrors.classTypeId !== undefined}
        >
          <option value="">Choose a class type</option>
          {classTypes.map((classType) => (
            <option key={classType.id} value={classType.id}>
              {classType.name}
            </option>
          ))}
        </select>
      </label>
      {fieldErrors.classTypeId !== undefined && <p role="alert">{fieldErrors.classTypeId}</p>}
      <label>
        Starts at
        <input type="datetime-local" name="startsAt" aria-invalid={fieldErrors.startsAt !== undefined} />
      </label>
      {fieldErrors.startsAt !== undefined && <p role="alert">{fieldErrors.startsAt}</p>}
      <label>
        Coach
        <input name="coach" autoComplete="off" aria-invalid={fieldErrors.coach !== undefined} />
      </label>
      {fieldErrors.coach !== undefined && <p role="alert">{fieldErrors.coach}</p>}
      <label>
        Capacity
        <input
          key={classTypeId}
          name="capacity"
          inputMode="numeric"
          autoComplete="off"
          defaultValue={chosen === undefined ? "" : String(chosen.defaultCapacity)}
          aria-invalid={fieldErrors.capacity !== undefined}
        />
      </label>
      {fieldErrors.capacity !== undefined && <p role="alert">{fieldErrors.capacity}</p>}
      <button type="submit" disabled={pending}>
        {pending ? "Scheduling…" : "Schedule session"}
      </button>
      {result.status === "scheduled" && (
        <p role="status">
          Scheduled {result.classTypeName} on {result.startsAtLabel}.
        </p>
      )}
    </form>
  );
}
