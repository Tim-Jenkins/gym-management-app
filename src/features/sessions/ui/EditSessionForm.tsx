"use client";

import { useActionState } from "react";
import type { EditSessionResult } from "../model";

const initial: EditSessionResult = { status: "idle" };

export type EditableSession = {
  readonly id: string;
  readonly coach: string;
  readonly startsAtWallClock: string;
  readonly capacity: number;
  readonly started: boolean;
};

export type SaveSessionChanges = (previous: EditSessionResult, form: FormData) => Promise<EditSessionResult>;

export function EditSessionForm({ session, saveChanges }: { readonly session: EditableSession; readonly saveChanges: SaveSessionChanges }) {
  const [result, formAction, pending] = useActionState(saveChanges, initial);
  const fieldErrors = result.status === "invalid" ? result.fieldErrors : {};

  return (
    <form action={formAction} aria-label="Edit session" noValidate>
      <input type="hidden" name="sessionId" value={session.id} />
      <label>
        Coach
        <input name="coach" autoComplete="off" defaultValue={session.coach} aria-invalid={fieldErrors.coach !== undefined} />
      </label>
      {fieldErrors.coach !== undefined && <p role="alert">{fieldErrors.coach}</p>}
      {session.started ? (
        <p data-testid="session-started">This session has started, so only the coach can change.</p>
      ) : (
        <>
          <label>
            Starts at
            <input
              type="datetime-local"
              name="startsAt"
              defaultValue={session.startsAtWallClock}
              aria-invalid={fieldErrors.startsAt !== undefined}
            />
          </label>
          <label>
            Capacity
            <input
              name="capacity"
              inputMode="numeric"
              autoComplete="off"
              defaultValue={String(session.capacity)}
              aria-invalid={fieldErrors.capacity !== undefined}
            />
          </label>
        </>
      )}
      {fieldErrors.startsAt !== undefined && <p role="alert">{fieldErrors.startsAt}</p>}
      {fieldErrors.capacity !== undefined && <p role="alert">{fieldErrors.capacity}</p>}
      <button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save changes"}
      </button>
      {result.status === "saved" && <p role="status">Saved.</p>}
      {result.status === "missing" && <p role="alert">This session no longer exists.</p>}
    </form>
  );
}
