"use server";

import { revalidatePath } from "next/cache";
import { addClassType, type ClassType, listClassTypes } from "@/features/class-types";
import { addMember, listMembers } from "@/features/members";
import { addSession, listSessions } from "@/features/sessions";
import { demoClassTypes, demoMembers, demoSessions, isEmptyGym, type LoadDemoDataResult, notEmptyMessage } from "../model";
import { gymContents } from "./contents";

export async function submitLoadDemoData(): Promise<LoadDemoDataResult> {
  if (!isEmptyGym(await gymContents())) return { status: "refused", message: notEmptyMessage };
  const now = new Date();
  const classTypes = new Map<string, ClassType>();
  for (const input of demoClassTypes) {
    const added = await addClassType(input);
    const classType = added.ok ? added.classType : added.existing;
    classTypes.set(classType.name, classType);
  }
  for (const input of demoMembers(now)) await addMember(input);
  for (const { classTypeName, startsAt, coach } of demoSessions(now)) {
    const classType = classTypes.get(classTypeName);
    if (classType === undefined) continue;
    await addSession({ classTypeId: classType.id, startsAt, coach, capacity: classType.defaultCapacity }, classType);
  }
  revalidatePath("/", "layout");
  const [members, storedClassTypes, sessions] = await Promise.all([listMembers(), listClassTypes(), listSessions()]);
  return { status: "loaded", loaded: { members: members.length, classTypes: storedClassTypes.length, sessions: sessions.length } };
}
