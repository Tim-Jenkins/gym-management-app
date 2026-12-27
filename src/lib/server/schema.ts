import "server-only";
import { sql } from "drizzle-orm";
import { bigint, check, date, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

function insertionOrder() {
  return bigint("seq", { mode: "number" }).generatedAlwaysAsIdentity();
}

function instant(name: string) {
  return timestamp(name, { withTimezone: true, mode: "date" });
}

function calendarDate(name: string) {
  return date(name, { mode: "string" });
}

export const members = pgTable(
  "members",
  {
    seq: insertionOrder(),
    id: uuid("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    joinedAt: instant("joined_at").notNull(),
    membershipPlan: text("membership_plan"),
    membershipStartsOn: calendarDate("membership_starts_on"),
    membershipLastDay: calendarDate("membership_last_day"),
  },
  (table) => [
    check("members_membership_has_plan_and_start", sql`(${table.membershipPlan} is null) = (${table.membershipStartsOn} is null)`),
    check("members_last_day_needs_membership", sql`${table.membershipLastDay} is null or ${table.membershipPlan} is not null`),
  ],
);

export const classTypes = pgTable("class_types", {
  seq: insertionOrder(),
  id: uuid("id").primaryKey(),
  name: text("name").notNull(),
  defaultDurationMinutes: integer("default_duration_minutes").notNull(),
  defaultCapacity: integer("default_capacity").notNull(),
  createdAt: instant("created_at").notNull(),
});

export const sessions = pgTable("sessions", {
  seq: insertionOrder(),
  id: uuid("id").primaryKey(),
  classTypeId: uuid("class_type_id")
    .notNull()
    .references(() => classTypes.id),
  startsAt: instant("starts_at").notNull(),
  durationMinutes: integer("duration_minutes").notNull(),
  coach: text("coach").notNull(),
  capacity: integer("capacity").notNull(),
  createdAt: instant("created_at").notNull(),
  cancelledAt: instant("cancelled_at"),
});

export const classPacks = pgTable("class_packs", {
  seq: insertionOrder(),
  id: uuid("id").primaryKey(),
  memberId: uuid("member_id")
    .notNull()
    .references(() => members.id),
  credits: integer("credits").notNull(),
  creditsUsed: integer("credits_used").notNull(),
  soldAt: instant("sold_at").notNull(),
});

export const bookings = pgTable(
  "bookings",
  {
    seq: insertionOrder(),
    id: uuid("id").primaryKey(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id),
    entitlement: text("entitlement").notNull(),
    classPackId: uuid("class_pack_id").references(() => classPacks.id),
    status: text("status").notNull(),
    bookedAt: instant("booked_at").notNull(),
    cancelledAt: instant("cancelled_at"),
  },
  (table) => [check("bookings_credit_names_its_pack", sql`(${table.entitlement} = 'credit') = (${table.classPackId} is not null)`)],
);

export const waitlist = pgTable("waitlist", {
  seq: insertionOrder(),
  id: uuid("id").primaryKey(),
  sessionId: uuid("session_id")
    .notNull()
    .references(() => sessions.id),
  memberId: uuid("member_id")
    .notNull()
    .references(() => members.id),
  status: text("status").notNull(),
  joinedAt: instant("joined_at").notNull(),
  leftAt: instant("left_at"),
});
