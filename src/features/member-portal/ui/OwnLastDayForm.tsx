"use client";

import { useActionState } from "react";
import type { LastDayResult } from "../model";
import { submitOwnLastDay } from "../server/actions";

const initial: LastDayResult = { status: "idle" };

export function OwnLastDayForm({
  lastDay,
  earliest,
  confirmation,
  removal,
  keepHref,
}: {
  readonly lastDay: string | null;
  readonly earliest: string;
  readonly confirmation: string;
  readonly removal: string;
  readonly keepHref: string;
}) {
  const [result, formAction, pending] = useActionState(submitOwnLastDay, initial);
  const change = lastDay === null ? "End membership" : "Move last day";

  return (
    <form action={formAction} aria-label={change} noValidate>
      {result.status === "confirm" ? (
        <>
          <p role="alert">{result.message}</p>
          <input type="hidden" name="lastDay" value={result.lastDay} />
          <button type="submit" name="confirm" value={confirmation} disabled={pending}>
            {pending ? "Saving…" : `Yes, ${change.toLowerCase()}`}
          </button>
          <a href={keepHref}>{"Don't change"}</a>
        </>
      ) : (
        <>
          <label>
            Last day
            <input key={lastDay ?? "none"} type="date" name="lastDay" min={earliest} defaultValue={lastDay ?? ""} />
          </label>
          <button type="submit" disabled={pending}>
            {change}
          </button>
          {lastDay !== null && (
            <button type="submit" name="intent" value={removal} disabled={pending}>
              Remove last day
            </button>
          )}
        </>
      )}
      {result.status === "done" && <p role="status">{result.message}</p>}
      {result.status === "refused" && <p role="alert">{result.message}</p>}
    </form>
  );
}
