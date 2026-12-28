import "server-only";
import { listClassTypes } from "@/features/class-types";
import { listMembers } from "@/features/members";
import { listSessions } from "@/features/sessions";
import type { GymContents } from "../model";

export async function gymContents(): Promise<GymContents> {
  const members = await listMembers();
  const classTypes = await listClassTypes();
  const sessions = await listSessions();
  return { members: members.length, classTypes: classTypes.length, sessions: sessions.length };
}
