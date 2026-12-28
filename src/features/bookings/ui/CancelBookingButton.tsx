"use client";

import { useActionState } from "react";
import type { CancelBookingResult } from "../model";
import { submitBookingCancellation } from "../server/actions";

const initial: CancelBookingResult = { status: "idle" };

export function CancelBookingButton({ bookingId, memberName }: { readonly bookingId: string; readonly memberName: string }) {
  const [result, formAction, pending] = useActionState(submitBookingCancellation, initial);

  return (
    <form action={formAction} aria-label={`Cancel ${memberName}'s booking`}>
      <input type="hidden" name="bookingId" value={bookingId} />
      <button type="submit" disabled={pending}>
        {pending ? "Cancelling…" : "Cancel booking"}
      </button>
      {result.status === "refused" && <p role="alert">{result.message}</p>}
    </form>
  );
}
