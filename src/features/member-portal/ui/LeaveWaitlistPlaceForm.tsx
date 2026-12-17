"use client";

import { useActionState } from "react";
import type { MyBookingResult } from "../model";
import { submitOwnWaitlistLeave } from "../server/actions";

const initial: MyBookingResult = { status: "idle" };

export function LeaveWaitlistPlaceForm({ entryId, sessionLabel }: { readonly entryId: string; readonly sessionLabel: string }) {
  const [result, formAction, pending] = useActionState(submitOwnWaitlistLeave, initial);

  return (
    <form action={formAction} aria-label={`Leave waitlist: ${sessionLabel}`}>
      <input type="hidden" name="entryId" value={entryId} />
      <button type="submit" disabled={pending}>
        {pending ? "Leaving…" : "Leave waitlist"}
      </button>
      {result.status === "refused" && <p role="alert">{result.message}</p>}
    </form>
  );
}
