import "server-only";
import { addClassType, type ClassType } from "@/features/class-types";
import { addMember } from "@/features/members";
import { addSession } from "@/features/sessions";
import { demoClassTypes, demoMembers, demoSessions, type GymContents, isEmptyGym } from "../model";
import { gymContents } from "./contents";

let lastLoad: Promise<unknown> = Promise.resolve();

function oneLoadAtATime<T>(load: () => Promise<T>): Promise<T> {
  const result = lastLoad.then(load);
  lastLoad = result.catch(() => undefined);
  return result;
}

async function addDemoClassType(input: (typeof demoClassTypes)[number]): Promise<ClassType> {
  const added = await addClassType(input);
  if (!added.ok) throw new Error(`Demo class type ${input.name} already exists in an empty gym`);
  return added.classType;
}

export function loadDemoDataIntoEmptyGym(now: Date): Promise<{ readonly ok: true; readonly loaded: GymContents } | { readonly ok: false }> {
  return oneLoadAtATime(async () => {
    if (!isEmptyGym(await gymContents())) return { ok: false };
    const classTypes = new Map<string, ClassType>();
    for (const input of demoClassTypes) classTypes.set(input.name, await addDemoClassType(input));
    for (const input of demoMembers(now)) {
      const added = await addMember(input);
      if (!added.ok) throw new Error(`Demo member ${input.email} already exists in an empty gym`);
    }
    for (const { classTypeName, startsAt, coach } of demoSessions(now)) {
      const classType = classTypes.get(classTypeName);
      if (classType === undefined) throw new Error(`Demo timetable uses ${classTypeName}, which is not a demo class type`);
      await addSession({ classTypeId: classType.id, startsAt, coach, capacity: classType.defaultCapacity }, classType);
    }
    return { ok: true, loaded: await gymContents() };
  });
}
