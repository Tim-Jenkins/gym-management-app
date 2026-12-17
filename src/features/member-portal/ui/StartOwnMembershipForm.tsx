"use client";

import { useActionState } from "react";
import type { MembershipResult } from "../model";
import { submitOwnMembershipStart } from "../server/actions";

const initial: MembershipResult = { status: "idle" };

export function StartOwnMembershipForm({ today }: { readonly today: string }) {
  const [result, formAction, pending] = useActionState(submitOwnMembershipStart, initial);

  return (
    <form action={formAction} aria-label="Start membership" noValidate>
      <label>
        Plan
        <select name="plan" defaultValue="monthly">
          <option value="monthly">Monthly</option>
          <option value="annual">Annual</option>
        </select>
      </label>
      <label>
        Start date
        <input type="date" name="startsOn" min={today} defaultValue={today} />
      </label>
      <button type="submit" disabled={pending}>
        {pending ? "Starting…" : "Start membership"}
      </button>
      {result.status === "done" && <p role="status">{result.message}</p>}
      {result.status === "refused" && <p role="alert">{result.message}</p>}
    </form>
  );
}
