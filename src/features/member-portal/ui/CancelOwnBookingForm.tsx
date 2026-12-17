"use client";

import { useActionState } from "react";
import type { MyBookingResult } from "../model";
import { submitOwnBookingCancellation } from "../server/actions";

const initial: MyBookingResult = { status: "idle" };

export function CancelOwnBookingForm({
  bookingId,
  sessionLabel,
  lateConfirmation,
  keepHref,
}: {
  readonly bookingId: string;
  readonly sessionLabel: string;
  readonly lateConfirmation: string;
  readonly keepHref: string;
}) {
  const [result, formAction, pending] = useActionState(submitOwnBookingCancellation, initial);

  return (
    <form action={formAction} aria-label={`Cancel booking: ${sessionLabel}`}>
      <input type="hidden" name="bookingId" value={bookingId} />
      {result.status === "confirm" ? (
        <>
          <p role="alert">{result.message}</p>
          <button type="submit" name="confirm" value={lateConfirmation} disabled={pending}>
            {pending ? "Cancelling…" : "Cancel anyway"}
          </button>
          <a href={keepHref}>Keep booking</a>
        </>
      ) : (
        <button type="submit" disabled={pending}>
          {pending ? "Cancelling…" : "Cancel booking"}
        </button>
      )}
      {result.status === "refused" && <p role="alert">{result.message}</p>}
    </form>
  );
}
