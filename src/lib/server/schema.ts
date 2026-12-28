import "server-only";
import { sql } from "drizzle-orm";
import { bigint, boolean, check, date, index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

function insertionOrder() {
  return bigint("seq", { mode: "number" }).generatedAlwaysAsIdentity();
}

function instant(name: string) {
  return timestamp(name, { withTimezone: true, mode: "date" });
}

function calendarDate(name: string) {
  return date(name, { mode: "string" });
}

export const accounts = pgTable(
  "accounts",
  {
    seq: insertionOrder(),
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    emailVerified: boolean("email_verified").notNull(),
    image: text("image"),
    createdAt: instant("created_at").notNull(),
    updatedAt: instant("updated_at").notNull(),
    kind: text("kind").notNull().default("member"),
  },
  (table) => [check("accounts_kind_is_known", sql`${table.kind} in ('member', 'staff')`)],
);

export const accountSessions = pgTable(
  "account_sessions",
  {
    seq: insertionOrder(),
    id: text("id").primaryKey(),
    token: text("token").notNull().unique(),
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    expiresAt: instant("expires_at").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: instant("created_at").notNull(),
    updatedAt: instant("updated_at").notNull(),
  },
  (table) => [index("account_sessions_account_id_idx").on(table.accountId)],
);

export const accountCredentials = pgTable(
  "account_credentials",
  {
    seq: insertionOrder(),
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    providerId: text("provider_id").notNull(),
    providerAccountId: text("provider_account_id").notNull(),
    password: text("password"),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: instant("access_token_expires_at"),
    refreshTokenExpiresAt: instant("refresh_token_expires_at"),
    scope: text("scope"),
    createdAt: instant("created_at").notNull(),
    updatedAt: instant("updated_at").notNull(),
  },
  (table) => [index("account_credentials_owner_id_idx").on(table.ownerId)],
);

export const accountVerifications = pgTable(
  "account_verifications",
  {
    seq: insertionOrder(),
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: instant("expires_at").notNull(),
    createdAt: instant("created_at").notNull(),
    updatedAt: instant("updated_at").notNull(),
  },
  (table) => [index("account_verifications_identifier_idx").on(table.identifier)],
);

export const staffSetupLinks = pgTable(
  "staff_setup_links",
  {
    seq: insertionOrder(),
    id: uuid("id").primaryKey(),
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: instant("expires_at").notNull(),
    createdAt: instant("created_at").notNull(),
  },
  (table) => [index("staff_setup_links_account_id_idx").on(table.accountId)],
);

export const members = pgTable(
  "members",
  {
    seq: insertionOrder(),
    id: uuid("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    accountId: text("account_id")
      .unique()
      .references(() => accounts.id),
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

export const signInFailures = pgTable("sign_in_failures", {
  seq: insertionOrder(),
  id: uuid("id").primaryKey(),
  email: text("email").notNull(),
  client: text("client").notNull(),
  failedAt: instant("failed_at").notNull(),
});
