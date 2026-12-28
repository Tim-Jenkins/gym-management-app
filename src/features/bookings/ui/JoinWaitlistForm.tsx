"use client";

import { useActionState } from "react";
import type { JoinWaitlistResult } from "../model";
import { submitWaitlistJoin } from "../server/actions";
import type { MemberChoice } from "./BookMemberForm";

const initial: JoinWaitlistResult = { status: "idle" };

export function JoinWaitlistForm({ sessionId, members }: { readonly sessionId: string; readonly members: readonly MemberChoice[] }) {
  const [result, formAction, pending] = useActionState(submitWaitlistJoin, initial);

  return (
    <form action={formAction} aria-label="Add to waitlist" noValidate>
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
        {pending ? "Adding…" : "Add to waitlist"}
      </button>
      {result.status === "joined" && <p role="status">{`Added ${result.memberName} to the waitlist at position ${String(result.position)}.`}</p>}
      {(result.status === "refused" || result.status === "invalid") && <p role="alert">{result.message}</p>}
    </form>
  );
}
