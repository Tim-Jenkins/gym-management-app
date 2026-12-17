import "server-only";
import { collection, createStore, readCollection } from "@/lib/server/json-store";
import { ClassType, ClassTypeId, findByName, type NewClassType, sortByName } from "../model";

const CLASS_TYPES = collection("class-types", ClassType);

const store = createStore();

export async function listClassTypes(): Promise<ClassType[]> {
  return sortByName(await readCollection(CLASS_TYPES));
}

export async function findClassType(id: ClassTypeId): Promise<ClassType | undefined> {
  const classTypes = await readCollection(CLASS_TYPES);
  return classTypes.find((classType) => classType.id === id);
}

export function addClassType(
  input: NewClassType,
): Promise<
  { readonly ok: true; readonly classType: ClassType } | { readonly ok: false; readonly reason: "duplicate"; readonly existing: ClassType }
> {
  return store.change(async (writer) => {
    const classTypes = await readCollection(CLASS_TYPES);
    const existing = findByName(classTypes, input.name);
    if (existing !== undefined) return { ok: false, reason: "duplicate", existing };
    const classType = ClassType.parse({
      ...input,
      id: ClassTypeId.parse(crypto.randomUUID()),
      createdAt: new Date().toISOString(),
    });
    await writer.write(CLASS_TYPES, [...classTypes, classType]);
    return { ok: true, classType };
  });
}
