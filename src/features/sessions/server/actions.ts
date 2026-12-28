"use server";

import { revalidatePath } from "next/cache";
import { ClassTypeId, findClassType } from "@/features/class-types";
import { formatStart, parseNewSession, type ScheduleSessionResult } from "../model";
import { addSession } from "./repository";
import { requireStaff } from "@/features/staff";

export async function submitNewSession(_previous: ScheduleSessionResult, form: FormData): Promise<ScheduleSessionResult> {
  await requireStaff();
  const parsed = parseNewSession(
    {
      classTypeId: form.get("classTypeId"),
      startsAt: form.get("startsAt"),
      coach: form.get("coach"),
      capacity: form.get("capacity"),
    },
    new Date(),
  );
  if (!parsed.ok) return { status: "invalid", fieldErrors: parsed.fieldErrors };
  const classType = await findClassType(ClassTypeId.parse(parsed.value.classTypeId));
  if (classType === undefined) return { status: "invalid", fieldErrors: { classTypeId: "Choose a class type" } };
  await addSession(parsed.value, classType);
  revalidatePath("/sessions");
  return { status: "scheduled", classTypeName: classType.name, startsAtLabel: formatStart(parsed.value.startsAt) };
}
