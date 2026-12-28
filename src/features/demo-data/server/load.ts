import "server-only";
import { changeMembershipLastDay, storeSeedBookings } from "@/features/bookings";
import { storeSeedClassPacks } from "@/features/class-packs";
import { addClassType, type ClassType } from "@/features/class-types";
import { type Member, signUpMember, storeSeedMemberships } from "@/features/members";
import { addSession, type Session, storeSeedSessions } from "@/features/sessions";
import { type CreateMemberAccount, memberAccountsSharingPassword } from "@/lib/server/auth";
import { bookings, classPacks, classTypes, members, sessions, waitlist } from "@/lib/server/schema";
import { changeTogether } from "@/lib/server/store";
import { demoActivity, demoClassTypes, demoLastDays, demoMembers, demoSessionSoon, demoSessions, type GymContents, isEmptyGym } from "../model";
import { gymContents } from "./contents";

const GYM_TABLES = [bookings, classPacks, classTypes, members, sessions, waitlist];

class DemoEmailTaken extends Error {
  constructor(readonly email: string) {
    super(`An account already uses the demo member email ${email}`);
  }
}

async function addDemoClassType(input: (typeof demoClassTypes)[number]): Promise<ClassType> {
  const added = await addClassType(input);
  if (!added.ok) throw new Error(`Demo class type ${input.name} already exists in an empty gym`);
  return added.classType;
}

async function signUpDemoMembers(now: Date, createAccount: CreateMemberAccount): Promise<Member[]> {
  const seeds = demoMembers(now);
  const signedUp: Member[] = [];
  for (const { name, email } of seeds) {
    const result = await signUpMember({ name, email }, () => createAccount({ name, email }));
    if (!result.ok) throw new DemoEmailTaken(email);
    signedUp.push(result.member);
  }
  const memberships = signedUp.flatMap((member) => {
    const membership = seeds.find((seed) => seed.email === member.email)?.membership ?? null;
    return membership === null ? [] : [{ memberId: member.id, membership }];
  });
  const stored = await storeSeedMemberships(memberships);
  const demo = signedUp.map((member) => stored.find((candidate) => candidate.id === member.id) ?? member);
  for (const { email, lastDay } of demoLastDays(now)) {
    const index = demo.findIndex((member) => member.email === email);
    const member = demo[index];
    if (member === undefined) throw new Error(`Demo last day is for ${email}, who is not a demo member`);
    const ended = await changeMembershipLastDay(member.id, lastDay, now);
    if (!ended.ok) throw new Error(`Demo member ${email} could not be given the last day ${lastDay}: ${ended.reason}`);
    demo[index] = ended.member;
  }
  return demo;
}

export type LoadDemoDataOutcome =
  | { readonly ok: true; readonly loaded: GymContents }
  | { readonly ok: false; readonly reason: "not-empty" }
  | { readonly ok: false; readonly reason: "email-taken"; readonly email: string };

export async function loadDemoDataIntoEmptyGym(now: Date, demoPassword: string): Promise<LoadDemoDataOutcome> {
  const createAccount = await memberAccountsSharingPassword(demoPassword);
  try {
    return await changeTogether(GYM_TABLES, async () => {
      if (!isEmptyGym(await gymContents())) return { ok: false, reason: "not-empty" };
      const demoClassTypesByName = new Map<string, ClassType>();
      for (const input of demoClassTypes) demoClassTypesByName.set(input.name, await addDemoClassType(input));
      const demo = await signUpDemoMembers(now, createAccount);
      const upcomingSessions: Session[] = [];
      for (const { classTypeName, startsAt, coach } of [demoSessionSoon(now), ...demoSessions(now)]) {
        const classType = demoClassTypesByName.get(classTypeName);
        if (classType === undefined) throw new Error(`Demo timetable uses ${classTypeName}, which is not a demo class type`);
        upcomingSessions.push(await addSession({ classTypeId: classType.id, startsAt, coach, capacity: classType.defaultCapacity }, classType));
      }
      const activity = demoActivity({ now, members: demo, classTypes: [...demoClassTypesByName.values()], upcomingSessions, newId: () => crypto.randomUUID() });
      await storeSeedSessions(activity.pastSessions);
      await storeSeedClassPacks(activity.classPacks);
      await storeSeedBookings({ bookings: activity.bookings, waitlist: activity.waitlist });
      return { ok: true, loaded: await gymContents() };
    });
  } catch (error) {
    if (error instanceof DemoEmailTaken) return { ok: false, reason: "email-taken", email: error.email };
    throw error;
  }
}
