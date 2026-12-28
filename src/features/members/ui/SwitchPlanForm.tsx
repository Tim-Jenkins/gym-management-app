"use client";

import { useActionState } from "react";
import type { MembershipFormResult, MembershipPlan } from "../model";
import { submitPlanSwitch } from "../server/actions";
import { planLabel } from "./planLabel";

const initial: MembershipFormResult = { status: "idle" };

export function SwitchPlanForm({ memberId, to }: { readonly memberId: string; readonly to: MembershipPlan }) {
  const [result, formAction, pending] = useActionState(submitPlanSwitch, initial);

  return (
    <form action={formAction} aria-label="Switch plan">
      <input type="hidden" name="memberId" value={memberId} />
      <button type="submit" name="plan" value={to} disabled={pending}>
        {pending ? "Switching…" : `Switch to ${planLabel[to]}`}
      </button>
      {result.status === "done" && <p role="status">{result.message}</p>}
      {result.status === "refused" && <p role="alert">{result.message}</p>}
    </form>
  );
}
