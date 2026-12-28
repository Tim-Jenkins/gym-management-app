"use server";

import { revalidatePath } from "next/cache";
import { getMember, MemberId } from "@/features/members";
import { parseNewClassPack, type SellClassPackResult } from "../model";
import { sellClassPack } from "./repository";
import { requireStaff } from "@/features/staff";

export async function submitClassPackSale(_previous: SellClassPackResult, form: FormData): Promise<SellClassPackResult> {
  await requireStaff();
  const parsed = parseNewClassPack({ credits: form.get("credits") });
  if (!parsed.ok) return { status: "invalid", fieldErrors: parsed.fieldErrors };
  const memberId = MemberId.safeParse(form.get("memberId"));
  const member = memberId.success ? await getMember(memberId.data) : undefined;
  if (member === undefined) return { status: "unknown-member" };
  const pack = await sellClassPack(member.id, parsed.value);
  revalidatePath(`/members/${member.id}`);
  return { status: "sold", pack };
}
