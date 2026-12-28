"use server";

import { revalidatePath } from "next/cache";
import { demoEmailTakenMessage, type LoadDemoDataResult, notEmptyMessage } from "../model";
import { loadDemoDataIntoEmptyGym } from "./load";
import { requireStaff } from "@/features/staff";
import { readDemoPassword } from "@/lib/server/env";

export async function submitLoadDemoData(): Promise<LoadDemoDataResult> {
  await requireStaff();
  const demoPassword = readDemoPassword();
  if (!demoPassword.ok) return { status: "refused", message: demoPassword.message };
  const result = await loadDemoDataIntoEmptyGym(new Date(), demoPassword.password);
  if (!result.ok) return { status: "refused", message: result.reason === "not-empty" ? notEmptyMessage : demoEmailTakenMessage(result.email) };
  revalidatePath("/", "layout");
  return { status: "loaded", loaded: result.loaded, demoPassword: demoPassword.password };
}
