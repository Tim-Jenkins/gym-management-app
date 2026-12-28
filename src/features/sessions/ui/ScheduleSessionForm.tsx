"use client";

import { useActionState, useState } from "react";
import { NOTHING_ENTERED, type ScheduleSessionResult } from "../model";
import { submitNewSession } from "../server/actions";

const initial: ScheduleSessionResult = { status: "idle" };

export type ClassTypeChoice = { readonly id: string; readonly name: string; readonly defaultCapacity: number };

export function ScheduleSessionForm({ classTypes }: { readonly classTypes: readonly ClassTypeChoice[] }) {
  const [result, formAction, pending] = useActionState(submitNewSession, initial);
  const [pick, setPick] = useState({ classTypeId: "", madeAfter: initial });
  const pickedSinceResult = pick.madeAfter === result ? pick.classTypeId : undefined;
  const chosen = classTypes.find((classType) => classType.id === pickedSinceResult);
  const fieldErrors = result.status === "invalid" ? result.fieldErrors : {};
  const entered = result.status === "invalid" ? result.entered : NOTHING_ENTERED;
  const capacityShown = pickedSinceResult === undefined ? entered.capacity : chosen === undefined ? "" : String(chosen.defaultCapacity);

  return (
    <form action={formAction} aria-label="Schedule session" noValidate>
      <label>
        Class type
        <select
          key={entered.classTypeId}
          name="classTypeId"
          defaultValue={entered.classTypeId}
          onChange={(event) => {
            setPick({ classTypeId: event.target.value, madeAfter: result });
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
        <input type="datetime-local" name="startsAt" defaultValue={entered.startsAt} aria-invalid={fieldErrors.startsAt !== undefined} />
      </label>
      {fieldErrors.startsAt !== undefined && <p role="alert">{fieldErrors.startsAt}</p>}
      <label>
        Coach
        <input name="coach" autoComplete="off" defaultValue={entered.coach} aria-invalid={fieldErrors.coach !== undefined} />
      </label>
      {fieldErrors.coach !== undefined && <p role="alert">{fieldErrors.coach}</p>}
      <label>
        Capacity
        <input
          key={pickedSinceResult ?? "entered"}
          name="capacity"
          inputMode="numeric"
          autoComplete="off"
          defaultValue={capacityShown}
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
