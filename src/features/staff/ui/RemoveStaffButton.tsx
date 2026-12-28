"use client";

import { useActionState } from "react";
import type { RemoveStaffResult } from "../model";
import { submitStaffRemoval } from "../server/actions";

const initial: RemoveStaffResult = { status: "idle" };

export function RemoveStaffButton({ accountId, name }: { readonly accountId: string; readonly name: string }) {
  const [result, formAction, pending] = useActionState(submitStaffRemoval.bind(null, accountId), initial);

  return (
    <form action={formAction} aria-label={`Remove ${name}'s staff account`}>
      <button type="submit" disabled={pending}>
        {pending ? "Removing…" : "Remove"}
      </button>
      {result.status === "refused" && <p role="alert">{result.message}</p>}
    </form>
  );
}
