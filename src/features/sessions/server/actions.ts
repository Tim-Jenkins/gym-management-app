"use server";

import { revalidatePath } from "next/cache";
import { ClassTypeId, findClassType } from "@/features/class-types";
import { type EditSessionResult, editSession, formatStart, parseNewSession, type ScheduleSessionResult, SessionId } from "../model";
import { addSession, findSession, saveSession } from "./repository";

export async function submitNewSession(_previous: ScheduleSessionResult, form: FormData): Promise<ScheduleSessionResult> {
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

export async function submitSessionChanges(_previous: EditSessionResult, form: FormData): Promise<EditSessionResult> {
  const id = SessionId.safeParse(form.get("sessionId"));
  const session = id.success ? await findSession(id.data) : undefined;
  if (session === undefined) return { status: "missing" };
  const edited = editSession(
    session,
    { coach: form.get("coach"), startsAt: form.get("startsAt"), capacity: form.get("capacity") },
    { now: new Date() },
  );
  if (!edited.ok) return { status: "invalid", fieldErrors: edited.fieldErrors };
  await saveSession(edited.session);
  revalidatePath("/sessions");
  revalidatePath(`/sessions/${session.id}`);
  return { status: "saved" };
}
