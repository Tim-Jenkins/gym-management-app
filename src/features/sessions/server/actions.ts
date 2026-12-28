"use server";

import { revalidatePath } from "next/cache";
import { ClassTypeId, findClassType } from "@/features/class-types";
import { formatStart, type NewSessionEntered, parseNewSession, type ScheduleSessionResult } from "../model";
import { addSession } from "./repository";
import { requireStaff } from "@/features/staff";

function formText(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

export async function submitNewSession(_previous: ScheduleSessionResult, form: FormData): Promise<ScheduleSessionResult> {
  await requireStaff();
  const entered: NewSessionEntered = {
    classTypeId: formText(form, "classTypeId"),
    startsAt: formText(form, "startsAt"),
    coach: formText(form, "coach"),
    capacity: formText(form, "capacity"),
  };
  const parsed = parseNewSession(entered, new Date());
  if (!parsed.ok) return { status: "invalid", fieldErrors: parsed.fieldErrors, entered };
  const classType = await findClassType(ClassTypeId.parse(parsed.value.classTypeId));
  if (classType === undefined) return { status: "invalid", fieldErrors: { classTypeId: "Choose a class type" }, entered };
  await addSession(parsed.value, classType);
  revalidatePath("/sessions");
  return { status: "scheduled", classTypeName: classType.name, startsAtLabel: formatStart(parsed.value.startsAt) };
}
