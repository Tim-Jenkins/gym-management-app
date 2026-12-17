"use client";

import { useActionState } from "react";
import type { LoadDemoDataResult } from "../model";
import { submitLoadDemoData } from "../server/actions";

const initial: LoadDemoDataResult = { status: "idle" };

export function LoadDemoDataForm({ offered }: { readonly offered: boolean }) {
  const [result, formAction, pending] = useActionState(submitLoadDemoData, initial);
  if (!offered && result.status === "idle") return null;

  return (
    <form action={formAction} aria-label="Load demo data">
      {offered && (
        <>
          <p>The gym is empty. Load some made-up members, class types, sessions, bookings, waitlists and class packs to try the app out.</p>
          <button type="submit" disabled={pending}>
            {pending ? "Loading…" : "Load demo data"}
          </button>
        </>
      )}
      {result.status === "loaded" && (
        <p role="status">
          Loaded {result.loaded.members} members, {result.loaded.classTypes} class types and {result.loaded.sessions} sessions.
        </p>
      )}
      {result.status === "refused" && <p role="alert">{result.message}</p>}
    </form>
  );
}
