"use client";

import { useActionState } from "react";
import type { LeaveWaitlistResult } from "../model";
import { submitWaitlistLeave } from "../server/actions";

const initial: LeaveWaitlistResult = { status: "idle" };

export function LeaveWaitlistButton({ entryId, memberName }: { readonly entryId: string; readonly memberName: string }) {
  const [result, formAction, pending] = useActionState(submitWaitlistLeave.bind(null, entryId), initial);

  return (
    <form action={formAction} aria-label={`Remove ${memberName} from the waitlist`}>
      <button type="submit" disabled={pending}>
        {pending ? "Removing…" : "Remove"}
      </button>
      {result.status === "refused" && <p role="alert">{result.message}</p>}
    </form>
  );
}
