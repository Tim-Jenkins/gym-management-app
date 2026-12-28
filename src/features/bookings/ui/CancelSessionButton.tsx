"use client";

import { useActionState } from "react";
import type { CancelSessionResult } from "../model";
import { submitSessionCancellation } from "../server/actions";

const initial: CancelSessionResult = { status: "idle" };

export function CancelSessionButton({ sessionId }: { readonly sessionId: string }) {
  const [result, formAction, pending] = useActionState(submitSessionCancellation, initial);

  return (
    <form action={formAction} aria-label="Cancel session">
      <input type="hidden" name="sessionId" value={sessionId} />
      <button type="submit" disabled={pending}>
        {pending ? "Cancelling…" : "Cancel session"}
      </button>
      {result.status === "refused" && <p role="alert">{result.message}</p>}
    </form>
  );
}
