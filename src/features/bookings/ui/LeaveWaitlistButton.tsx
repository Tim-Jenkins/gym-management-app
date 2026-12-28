"use client";

import { useActionState } from "react";
import type { LeaveWaitlistResult } from "../model";
import { submitWaitlistLeave } from "../server/actions";

const initial: LeaveWaitlistResult = { status: "idle" };

export function LeaveWaitlistButton({ entryId, memberName }: { readonly entryId: string; readonly memberName: string }) {
  const [result, formAction, pending] = useActionState(submitWaitlistLeave, initial);

  return (
    <form action={formAction} aria-label={`Remove ${memberName} from the waitlist`}>
      <input type="hidden" name="entryId" value={entryId} />
      <button type="submit" disabled={pending}>
        {pending ? "Removing…" : "Remove"}
      </button>
      {result.status === "refused" && <p role="alert">{result.message}</p>}
    </form>
  );
}
