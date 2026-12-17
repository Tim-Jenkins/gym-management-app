"use client";

import { useActionState } from "react";
import type { MembershipResult } from "../model";
import { submitOwnClassPackPurchase } from "../server/actions";

const initial: MembershipResult = { status: "idle" };

export function BuyClassPackForm() {
  const [result, formAction, pending] = useActionState(submitOwnClassPackPurchase, initial);

  return (
    <form action={formAction} aria-label="Buy class pack" noValidate>
      <label>
        Credits
        <input name="credits" inputMode="numeric" autoComplete="off" aria-invalid={result.status === "refused"} />
      </label>
      <button type="submit" disabled={pending}>
        {pending ? "Buying…" : "Buy class pack"}
      </button>
      {result.status === "done" && <p role="status">{result.message}</p>}
      {result.status === "refused" && <p role="alert">{result.message}</p>}
    </form>
  );
}
