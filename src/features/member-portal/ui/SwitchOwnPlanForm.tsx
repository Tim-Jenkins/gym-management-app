"use client";

import { useActionState } from "react";
import type { MembershipResult } from "../model";
import { submitOwnPlanSwitch } from "../server/actions";

const initial: MembershipResult = { status: "idle" };

export function SwitchOwnPlanForm({ to, label }: { readonly to: string; readonly label: string }) {
  const [result, formAction, pending] = useActionState(submitOwnPlanSwitch, initial);

  return (
    <form action={formAction} aria-label="Switch plan">
      <button type="submit" name="plan" value={to} disabled={pending}>
        {pending ? "Switching…" : `Switch to ${label}`}
      </button>
      {result.status === "done" && <p role="status">{result.message}</p>}
      {result.status === "refused" && <p role="alert">{result.message}</p>}
    </form>
  );
}
