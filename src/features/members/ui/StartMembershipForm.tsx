"use client";

import { useActionState } from "react";
import type { MembershipFormResult } from "../model";
import { submitMembershipStart } from "../server/actions";

const initial: MembershipFormResult = { status: "idle" };

export function StartMembershipForm({ memberId, today }: { readonly memberId: string; readonly today: string }) {
  const [result, formAction, pending] = useActionState(submitMembershipStart, initial);
  const fieldErrors = result.status === "invalid" ? result.fieldErrors : {};

  return (
    <form action={formAction} aria-label="Start membership" noValidate>
      <input type="hidden" name="memberId" value={memberId} />
      <label>
        Plan
        <select name="plan" defaultValue="monthly" aria-invalid={fieldErrors.plan !== undefined}>
          <option value="monthly">Monthly</option>
          <option value="annual">Annual</option>
        </select>
      </label>
      {fieldErrors.plan !== undefined && <p role="alert">{fieldErrors.plan}</p>}
      <label>
        Start date
        <input type="date" name="startsOn" min={today} defaultValue={today} aria-invalid={fieldErrors.startsOn !== undefined} />
      </label>
      {fieldErrors.startsOn !== undefined && <p role="alert">{fieldErrors.startsOn}</p>}
      <button type="submit" disabled={pending}>
        {pending ? "Starting…" : "Start membership"}
      </button>
      {result.status === "done" && <p role="status">{result.message}</p>}
      {result.status === "refused" && <p role="alert">{result.message}</p>}
    </form>
  );
}
