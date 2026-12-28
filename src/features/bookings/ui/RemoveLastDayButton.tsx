"use client";

import { useActionState } from "react";
import type { MembershipLastDayResult } from "../model";
import { submitLastDayRemoval } from "../server/actions";

const initial: MembershipLastDayResult = { status: "idle" };

export function RemoveLastDayButton({ memberId }: { readonly memberId: string }) {
  const [result, formAction, pending] = useActionState(submitLastDayRemoval, initial);

  return (
    <form action={formAction} aria-label="Remove last day">
      <input type="hidden" name="memberId" value={memberId} />
      <button type="submit" disabled={pending}>
        {pending ? "Removing…" : "Remove last day"}
      </button>
      {result.status === "refused" && <p role="alert">{result.message}</p>}
    </form>
  );
}
