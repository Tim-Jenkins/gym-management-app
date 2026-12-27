import "server-only";
import { classTypes } from "@/lib/server/schema";
import { collection, createStore } from "@/lib/server/store";
import { ClassType, ClassTypeId, findByName, type NewClassType, sortByName } from "../model";

const CLASS_TYPES = collection(classTypes, ClassType, {
  toRow: (classType: ClassType) => ({ ...classType, createdAt: new Date(classType.createdAt) }),
  fromRow: (row) => ({ ...row, createdAt: row.createdAt.toISOString() }),
});

const store = createStore([CLASS_TYPES]);

export async function listClassTypes(): Promise<ClassType[]> {
  return sortByName(await store.read(CLASS_TYPES));
}

export async function findClassType(id: ClassTypeId): Promise<ClassType | undefined> {
  const classTypes = await store.read(CLASS_TYPES);
  return classTypes.find((classType) => classType.id === id);
}

export function addClassType(
  input: NewClassType,
): Promise<
  { readonly ok: true; readonly classType: ClassType } | { readonly ok: false; readonly reason: "duplicate"; readonly existing: ClassType }
> {
  return store.change(async (writer) => {
    const classTypes = await writer.read(CLASS_TYPES);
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
