import "server-only";
import { changeMembershipLastDay, storeSeedBookings } from "@/features/bookings";
import { storeSeedClassPacks } from "@/features/class-packs";
import { addClassType, type ClassType } from "@/features/class-types";
import { addMember, type Member } from "@/features/members";
import { addSession, type Session, storeSeedSessions } from "@/features/sessions";
import { createChangeQueue } from "@/lib/server/change-queue";
import { demoActivity, demoClassTypes, demoLastDays, demoMembers, demoSessionSoon, demoSessions, type GymContents, isEmptyGym } from "../model";
import { gymContents } from "./contents";

const oneLoadAtATime = createChangeQueue();

async function addDemoClassType(input: (typeof demoClassTypes)[number]): Promise<ClassType> {
  const added = await addClassType(input);
  if (!added.ok) throw new Error(`Demo class type ${input.name} already exists in an empty gym`);
  return added.classType;
}

async function addDemoMembers(now: Date): Promise<Member[]> {
  const members: Member[] = [];
  for (const input of demoMembers(now)) {
    const added = await addMember(input);
    if (!added.ok) throw new Error(`Demo member ${input.email} already exists in an empty gym`);
    members.push(added.member);
  }
  for (const { email, lastDay } of demoLastDays(now)) {
    const index = members.findIndex((member) => member.email === email);
    const member = members[index];
    if (member === undefined) throw new Error(`Demo last day is for ${email}, who is not a demo member`);
    const ended = await changeMembershipLastDay(member.id, lastDay, now);
    if (!ended.ok) throw new Error(`Demo member ${email} could not be given the last day ${lastDay}: ${ended.reason}`);
    members[index] = ended.member;
  }
  return members;
}

export function loadDemoDataIntoEmptyGym(now: Date): Promise<{ readonly ok: true; readonly loaded: GymContents } | { readonly ok: false }> {
  return oneLoadAtATime(async () => {
    if (!isEmptyGym(await gymContents())) return { ok: false };
    const classTypes = new Map<string, ClassType>();
    for (const input of demoClassTypes) classTypes.set(input.name, await addDemoClassType(input));
    const members = await addDemoMembers(now);
    const upcomingSessions: Session[] = [];
    for (const { classTypeName, startsAt, coach } of [demoSessionSoon(now), ...demoSessions(now)]) {
      const classType = classTypes.get(classTypeName);
      if (classType === undefined) throw new Error(`Demo timetable uses ${classTypeName}, which is not a demo class type`);
      upcomingSessions.push(await addSession({ classTypeId: classType.id, startsAt, coach, capacity: classType.defaultCapacity }, classType));
    }
    const activity = demoActivity({ now, members, classTypes: [...classTypes.values()], upcomingSessions, newId: () => crypto.randomUUID() });
    await storeSeedSessions(activity.pastSessions);
    await storeSeedClassPacks(activity.classPacks);
    await storeSeedBookings({ bookings: activity.bookings, waitlist: activity.waitlist });
    return { ok: true, loaded: await gymContents() };
  });
}
