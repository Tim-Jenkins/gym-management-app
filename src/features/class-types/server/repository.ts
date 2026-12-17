import "server-only";
import { createChangeQueue } from "@/lib/server/change-queue";
import { readCollection, writeCollection } from "@/lib/server/json-store";
import { ClassType, ClassTypeId, findByName, type NewClassType, sortByName } from "../model";

const COLLECTION = "class-types";

const oneChangeAtATime = createChangeQueue();

export async function listClassTypes(): Promise<ClassType[]> {
  return sortByName(await readCollection(COLLECTION, ClassType));
}

export async function findClassType(id: ClassTypeId): Promise<ClassType | undefined> {
  const classTypes = await readCollection(COLLECTION, ClassType);
  return classTypes.find((classType) => classType.id === id);
}

export function addClassType(
  input: NewClassType,
): Promise<
  { readonly ok: true; readonly classType: ClassType } | { readonly ok: false; readonly reason: "duplicate"; readonly existing: ClassType }
> {
  return oneChangeAtATime(async () => {
    const classTypes = await readCollection(COLLECTION, ClassType);
    const existing = findByName(classTypes, input.name);
    if (existing !== undefined) return { ok: false, reason: "duplicate", existing };
    const classType = ClassType.parse({
      ...input,
      id: ClassTypeId.parse(crypto.randomUUID()),
      createdAt: new Date().toISOString(),
    });
    await writeCollection(COLLECTION, [...classTypes, classType]);
    return { ok: true, classType };
  });
}
