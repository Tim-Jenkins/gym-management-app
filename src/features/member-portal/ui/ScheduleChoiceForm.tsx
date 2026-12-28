"use client";

import { useActionState } from "react";
import type { MemberPlace } from "@/features/bookings";
import type { ScheduleChoiceResult } from "../model";
import { submitScheduleChoice } from "../server/actions";

const initial: ScheduleChoiceResult = { status: "idle" };

const buttonLabels = {
  book: { idle: "Book", pending: "Booking…" },
  waitlist: { idle: "Join waitlist", pending: "Joining…" },
} as const satisfies Record<Exclude<MemberPlace["offer"], "none">, { readonly idle: string; readonly pending: string }>;

export function ScheduleChoiceForm({ sessionId, offer, sessionLabel }: { readonly sessionId: string; readonly offer: MemberPlace["offer"]; readonly sessionLabel: string }) {
  const [result, formAction, pending] = useActionState(submitScheduleChoice, initial);

  return (
    <form action={formAction} aria-label={sessionLabel}>
      <input type="hidden" name="sessionId" value={sessionId} />
      {offer !== "none" && (
        <button type="submit" name="choice" value={offer} disabled={pending}>
          {pending ? buttonLabels[offer].pending : buttonLabels[offer].idle}
        </button>
      )}
      {result.status === "done" && <p role="status">{result.message}</p>}
      {result.status === "refused" && <p role="alert">{result.message}</p>}
    </form>
  );
}
