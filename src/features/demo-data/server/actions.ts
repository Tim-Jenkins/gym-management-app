"use server";

import { revalidatePath } from "next/cache";
import { type LoadDemoDataResult, notEmptyMessage } from "../model";
import { loadDemoDataIntoEmptyGym } from "./load";

export async function submitLoadDemoData(): Promise<LoadDemoDataResult> {
  const result = await loadDemoDataIntoEmptyGym(new Date());
  if (!result.ok) return { status: "refused", message: notEmptyMessage };
  revalidatePath("/", "layout");
  return { status: "loaded", loaded: result.loaded };
}
