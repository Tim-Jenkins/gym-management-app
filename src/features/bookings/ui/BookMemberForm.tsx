"use client";

import { useActionState } from "react";
import type { BookResult } from "../model";
import { submitBooking } from "../server/actions";

const initial: BookResult = { status: "idle" };

export type MemberChoice = { readonly id: string; readonly name: string };

export function BookMemberForm({ sessionId, members }: { readonly sessionId: string; readonly members: readonly MemberChoice[] }) {
  const [result, formAction, pending] = useActionState(submitBooking, initial);

  return (
    <form action={formAction} aria-label="Book member" noValidate>
      <input type="hidden" name="sessionId" value={sessionId} />
      <label>
        Member
        <select name="memberId" defaultValue="" aria-invalid={result.status === "invalid"}>
          <option value="">Choose a member</option>
          {members.map((member) => (
            <option key={member.id} value={member.id}>
              {member.name}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" disabled={pending}>
        {pending ? "Booking…" : "Book"}
      </button>
      {result.status === "booked" && (
        <p role="status">
          Booked {result.memberName}
          {result.usedCredit ? " using 1 credit." : " on their membership."}
        </p>
      )}
      {(result.status === "refused" || result.status === "invalid") && <p role="alert">{result.message}</p>}
    </form>
  );
}
