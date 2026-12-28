"use client";

import { useActionState } from "react";
import { creditsLabel, type SellClassPackResult } from "../model";
import { submitClassPackSale } from "../server/actions";

const initial: SellClassPackResult = { status: "idle" };

export function SellClassPackForm({ memberId }: { readonly memberId: string }) {
  const [result, formAction, pending] = useActionState(submitClassPackSale, initial);
  const fieldErrors = result.status === "invalid" ? result.fieldErrors : {};

  return (
    <form action={formAction} aria-label="Sell class pack" noValidate>
      <input type="hidden" name="memberId" value={memberId} />
      <label>
        Credits
        <input name="credits" inputMode="numeric" autoComplete="off" aria-invalid={fieldErrors.credits !== undefined} />
      </label>
      {fieldErrors.credits !== undefined && <p role="alert">{fieldErrors.credits}</p>}
      <button type="submit" disabled={pending}>
        {pending ? "Selling…" : "Sell class pack"}
      </button>
      {result.status === "sold" && <p role="status">Sold a pack of {creditsLabel(result.pack.credits)}.</p>}
      {result.status === "unknown-member" && <p role="alert">This member no longer exists.</p>}
    </form>
  );
}
