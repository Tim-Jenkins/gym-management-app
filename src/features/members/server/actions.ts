"use server";

import { revalidatePath } from "next/cache";
import { type AddMemberResult, parseNewMember } from "../model";
import { addMember } from "./repository";

export async function submitNewMember(_previous: AddMemberResult, form: FormData): Promise<AddMemberResult> {
  const parsed = parseNewMember({
    name: form.get("name"),
    email: form.get("email"),
    plan: form.get("plan"),
    startsOn: form.get("startsOn"),
  });
  if (!parsed.ok) return { status: "invalid", fieldErrors: parsed.fieldErrors };
  const result = await addMember(parsed.value);
  if (!result.ok) return { status: "duplicate", email: parsed.value.email };
  revalidatePath("/members");
  return { status: "added", member: result.member };
}
