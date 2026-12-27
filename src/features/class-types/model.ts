import { z } from "zod";

export const ClassTypeId = z.uuid().brand<"ClassTypeId">();
export type ClassTypeId = z.infer<typeof ClassTypeId>;

function positiveWholeNumber(message: string) {
  return z.preprocess(
    (value) => (typeof value === "string" && /^\d+$/.test(value.trim()) ? Number(value.trim()) : value),
    z.number({ error: message }).int(message).positive(message),
  );
}

export const NewClassType = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter the class type's name")
    .max(60, "Keep the name to 60 characters or fewer")
    .refine((name) => !name.includes("\u0000"), "Remove the hidden character from the name"),
  defaultDurationMinutes: positiveWholeNumber("Enter the duration as a whole number of minutes above zero"),
  defaultCapacity: positiveWholeNumber("Enter the capacity as a whole number of places above zero"),
});
export type NewClassType = z.infer<typeof NewClassType>;

export const ClassType = NewClassType.extend({
  id: ClassTypeId,
  createdAt: z.iso.datetime(),
});
export type ClassType = z.infer<typeof ClassType>;

export type ClassTypeFieldErrors = Partial<Record<keyof NewClassType, string>>;

export type AddClassTypeResult =
  | { readonly status: "idle" }
  | { readonly status: "added"; readonly classType: ClassType }
  | { readonly status: "invalid"; readonly fieldErrors: ClassTypeFieldErrors }
  | { readonly status: "duplicate"; readonly existingName: string };

export function parseNewClassType(input: unknown):
  | { readonly ok: true; readonly value: NewClassType }
  | { readonly ok: false; readonly fieldErrors: ClassTypeFieldErrors } {
  const result = NewClassType.safeParse(input);
  if (result.success) return { ok: true, value: result.data };
  const fieldErrors: ClassTypeFieldErrors = {};
  for (const issue of result.error.issues) {
    const field = NewClassType.keyof().safeParse(issue.path[0]);
    if (field.success && fieldErrors[field.data] === undefined) {
      fieldErrors[field.data] = issue.message;
    }
  }
  return { ok: false, fieldErrors };
}

export function findByName(classTypes: readonly ClassType[], name: string): ClassType | undefined {
  const wanted = name.trim().toLocaleLowerCase();
  return classTypes.find((classType) => classType.name.toLocaleLowerCase() === wanted);
}

export function sortByName(classTypes: readonly ClassType[]): ClassType[] {
  return [...classTypes].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}
