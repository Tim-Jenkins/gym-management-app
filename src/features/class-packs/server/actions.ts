"use server";

import { revalidatePath } from "next/cache";
import { getMember } from "@/features/members";
import { parseNewClassPack, type SellClassPackResult } from "../model";
import { sellClassPack } from "./repository";
import { requireStaff } from "@/features/staff";

export async function submitClassPackSale(memberId: string, _previous: SellClassPackResult, form: FormData): Promise<SellClassPackResult> {
  await requireStaff();
  const parsed = parseNewClassPack({ credits: form.get("credits") });
  if (!parsed.ok) return { status: "invalid", fieldErrors: parsed.fieldErrors };
  const member = await getMember(memberId);
  if (member === undefined) return { status: "unknown-member" };
  const pack = await sellClassPack(member.id, parsed.value);
  revalidatePath(`/members/${member.id}`);
  return { status: "sold", pack };
}
