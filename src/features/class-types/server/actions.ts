"use server";

import { revalidatePath } from "next/cache";
import { type AddClassTypeResult, parseNewClassType } from "../model";
import { addClassType } from "./repository";
import { requireStaff } from "@/features/staff";

export async function submitNewClassType(_previous: AddClassTypeResult, form: FormData): Promise<AddClassTypeResult> {
  await requireStaff();
  const parsed = parseNewClassType({
    name: form.get("name"),
    defaultDurationMinutes: form.get("defaultDurationMinutes"),
    defaultCapacity: form.get("defaultCapacity"),
  });
  if (!parsed.ok) return { status: "invalid", fieldErrors: parsed.fieldErrors };
  const result = await addClassType(parsed.value);
  if (!result.ok) return { status: "duplicate", existingName: result.existing.name };
  revalidatePath("/class-types");
  return { status: "added", classType: result.classType };
}
