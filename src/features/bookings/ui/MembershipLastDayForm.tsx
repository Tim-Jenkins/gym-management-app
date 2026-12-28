"use client";

import { useActionState, useState } from "react";
import { bookingsCountLabel, isAfterLastDay, type MembershipLastDayResult } from "../model";
import { submitMembershipLastDay } from "../server/actions";

const initial: MembershipLastDayResult = { status: "idle" };

function LastDayField({ earliest, shown, sessionDates }: { readonly earliest: string; readonly shown: string; readonly sessionDates: readonly string[] }) {
  const [chosen, setChosen] = useState(shown);
  const willCancel = chosen === "" ? 0 : sessionDates.filter((date) => isAfterLastDay(date, chosen)).length;

  return (
    <>
      <label>
        Last day
        <input
          type="date"
          name="lastDay"
          min={earliest}
          defaultValue={shown}
          onChange={(event) => {
            setChosen(event.target.value);
          }}
        />
      </label>
      {chosen !== "" && (
        <p data-testid="last-day-preview">{`This cancels ${bookingsCountLabel(willCancel)} paid by the membership after the last day.`}</p>
      )}
    </>
  );
}

export function MembershipLastDayForm({
  memberId,
  earliest,
  lastDay,
  sessionDates,
}: {
  readonly memberId: string;
  readonly earliest: string;
  readonly lastDay: string | null;
  readonly sessionDates: readonly string[];
}) {
  const [result, formAction, pending] = useActionState(submitMembershipLastDay, initial);
  const saved = lastDay ?? "";
  const refusedNow = result.status === "refused" && result.entered.savedLastDay === saved ? result : undefined;

  return (
    <form action={formAction} aria-label={lastDay === null ? "End membership" : "Move last day"} noValidate>
      <input type="hidden" name="memberId" value={memberId} />
      <input type="hidden" name="savedLastDay" value={saved} />
      <LastDayField
        key={lastDay ?? "none"}
        earliest={earliest}
        shown={refusedNow === undefined ? saved : refusedNow.entered.lastDay}
        sessionDates={sessionDates}
      />
      <button type="submit" disabled={pending}>
        {pending ? "Saving…" : lastDay === null ? "End membership" : "Move last day"}
      </button>
      {result.status === "done" && result.lastDay === lastDay && <p role="status">{result.message}</p>}
      {refusedNow !== undefined && <p role="alert">{refusedNow.message}</p>}
    </form>
  );
}
