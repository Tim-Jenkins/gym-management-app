import { z } from "zod";

export const SessionId = z.uuid().brand<"SessionId">();
export type SessionId = z.infer<typeof SessionId>;

const MINUTE_MS = 60_000;
const WALL_CLOCK = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

const CAPACITY_ERROR = "Enter the capacity as a whole number of places above zero";
const START_ERROR = "Enter the start date and time";
const FUTURE_START_ERROR = "Choose a start time in the future";

export function parseWallClock(text: string): Date | undefined {
  const match = WALL_CLOCK.exec(text.trim());
  if (match === null) return undefined;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  if (year === undefined || month === undefined || day === undefined || hour === undefined || minute === undefined) return undefined;
  const date = new Date(year, month - 1, day, hour, minute);
  return toWallClock(date) === text.trim() ? date : undefined;
}

function twoDigits(value: number): string {
  return String(value).padStart(2, "0");
}

export function toWallClock(date: Date): string {
  return `${String(date.getFullYear())}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}T${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}`;
}

function wallClock() {
  return z.preprocess((value) => (typeof value === "string" ? (parseWallClock(value) ?? value) : value), z.date({ error: START_ERROR }));
}

function positiveWholeNumber(message: string) {
  return z.preprocess(
    (value) => (typeof value === "string" && /^\d+$/.test(value.trim()) ? Number(value.trim()) : value),
    z.number({ error: message }).int(message).positive(message),
  );
}

const coachName = z.string({ error: "Enter the coach's name" }).trim().min(1, "Enter the coach's name").max(60, "Keep the coach's name to 60 characters or fewer");

function absentAsUndefined<T extends z.ZodType>(schema: T) {
  return z.preprocess((value) => (value === null ? undefined : value), schema.optional());
}

export const Session = z.object({
  id: SessionId,
  classTypeId: z.uuid(),
  startsAt: z.iso.datetime(),
  durationMinutes: z.number().int().positive(),
  coach: z.string().min(1),
  capacity: z.number().int().positive(),
  createdAt: z.iso.datetime(),
  cancelledAt: z.iso.datetime().nullable().default(null),
});
export type Session = z.infer<typeof Session>;

function newSessionSchema(now: Date) {
  return z.object({
    classTypeId: z.uuid({ error: "Choose a class type" }),
    startsAt: wallClock().refine((startsAt) => startsAt > now, FUTURE_START_ERROR),
    coach: coachName,
    capacity: positiveWholeNumber(CAPACITY_ERROR),
  });
}
export type NewSession = z.infer<ReturnType<typeof newSessionSchema>>;
export type NewSessionFieldErrors = Partial<Record<keyof NewSession, string>>;

const SessionChanges = z.object({
  coach: coachName,
  startsAt: absentAsUndefined(wallClock()),
  capacity: absentAsUndefined(positiveWholeNumber(CAPACITY_ERROR)),
});
export type SessionChanges = z.infer<typeof SessionChanges>;
export type SessionChangeErrors = Partial<Record<keyof SessionChanges, string>>;

export type ScheduleSessionResult =
  | { readonly status: "idle" }
  | { readonly status: "scheduled"; readonly classTypeName: string; readonly startsAtLabel: string }
  | { readonly status: "invalid"; readonly fieldErrors: NewSessionFieldErrors };

export type EditSessionResult =
  | { readonly status: "idle" }
  | { readonly status: "saved" }
  | { readonly status: "invalid"; readonly fieldErrors: SessionChangeErrors }
  | { readonly status: "missing" };

function fieldErrorsFrom<Field extends string>(error: z.ZodError, fields: readonly Field[]): Partial<Record<Field, string>> {
  const fieldErrors: Partial<Record<Field, string>> = {};
  for (const issue of error.issues) {
    const field = fields.find((candidate) => candidate === issue.path[0]);
    if (field !== undefined && fieldErrors[field] === undefined) fieldErrors[field] = issue.message;
  }
  return fieldErrors;
}

export function parseNewSession(
  input: unknown,
  now: Date,
): { readonly ok: true; readonly value: NewSession } | { readonly ok: false; readonly fieldErrors: NewSessionFieldErrors } {
  const schema = newSessionSchema(now);
  const result = schema.safeParse(input);
  if (result.success) return { ok: true, value: result.data };
  return { ok: false, fieldErrors: fieldErrorsFrom(result.error, schema.keyof().options) };
}

export function sessionStartsAt(session: Session): Date {
  return new Date(session.startsAt);
}

export function sessionEndsAt(session: Session): Date {
  return new Date(sessionStartsAt(session).getTime() + session.durationMinutes * MINUTE_MS);
}

export function hasStarted(session: Session, now: Date): boolean {
  return now >= sessionStartsAt(session);
}

export function sortByStart(sessions: readonly Session[]): Session[] {
  return [...sessions].sort((a, b) => sessionStartsAt(a).getTime() - sessionStartsAt(b).getTime());
}

export function isCancelled(session: Session): boolean {
  return session.cancelledAt !== null;
}

export function cancelSessionAt(
  session: Session,
  now: Date,
): { readonly ok: true; readonly session: Session } | { readonly ok: false; readonly reason: "already-cancelled" | "started" } {
  if (isCancelled(session)) return { ok: false, reason: "already-cancelled" };
  if (hasStarted(session, now)) return { ok: false, reason: "started" };
  return { ok: true, session: { ...session, cancelledAt: now.toISOString() } };
}

export type EditContext = { readonly now: Date; readonly bookedCount: number; readonly hasAnyBooking: boolean };

type ProposedEdit = {
  readonly session: Session;
  readonly startsAt: Date;
  readonly capacity: number;
  readonly startChanged: boolean;
  readonly capacityChanged: boolean;
  readonly context: EditContext;
};

type EditRule = (edit: ProposedEdit) => SessionChangeErrors;

const onlyCoachChangesOnceStarted: EditRule = ({ session, startChanged, capacityChanged, context }) =>
  hasStarted(session, context.now)
    ? {
        ...(startChanged ? { startsAt: "The session has started, so its start time can't change" } : {}),
        ...(capacityChanged ? { capacity: "The session has started, so its capacity can't change" } : {}),
      }
    : {};

const startMovesOnlyIntoTheFuture: EditRule = ({ startsAt, startChanged, context }) =>
  startChanged && startsAt <= context.now ? { startsAt: FUTURE_START_ERROR } : {};

const startFixedOnceAnyoneBooked: EditRule = ({ startChanged, context }) =>
  startChanged && context.hasAnyBooking ? { startsAt: "This session has bookings, so its start time can't change" } : {};

const capacityNotBelowBooked: EditRule = ({ capacity, capacityChanged, context }) =>
  capacityChanged && capacity < context.bookedCount
    ? { capacity: `${String(context.bookedCount)} members are booked, so the capacity can't go below ${String(context.bookedCount)}` }
    : {};

const editRules: readonly EditRule[] = [onlyCoachChangesOnceStarted, startMovesOnlyIntoTheFuture, startFixedOnceAnyoneBooked, capacityNotBelowBooked];

export type SessionChangesInput = { readonly coach: unknown; readonly startsAt?: unknown; readonly capacity?: unknown };

export function editSession(
  session: Session,
  input: SessionChangesInput,
  context: EditContext,
): { readonly ok: true; readonly session: Session } | { readonly ok: false; readonly fieldErrors: SessionChangeErrors } {
  const coach = SessionChanges.shape.coach.safeParse(input.coach);
  const startsAt = SessionChanges.shape.startsAt.safeParse(input.startsAt);
  const capacity = SessionChanges.shape.capacity.safeParse(input.capacity);
  const proposedStart = (startsAt.success ? startsAt.data : undefined) ?? sessionStartsAt(session);
  const proposedCapacity = (capacity.success ? capacity.data : undefined) ?? session.capacity;
  const edit: ProposedEdit = {
    session,
    startsAt: proposedStart,
    capacity: proposedCapacity,
    startChanged: proposedStart.getTime() !== sessionStartsAt(session).getTime(),
    capacityChanged: proposedCapacity !== session.capacity,
    context,
  };
  const fieldErrors = editRules.reduce<SessionChangeErrors>((errors, rule) => ({ ...rule(edit), ...errors }), {
    ...(coach.success ? {} : { coach: firstMessage(coach.error) }),
    ...(startsAt.success ? {} : { startsAt: firstMessage(startsAt.error) }),
    ...(capacity.success ? {} : { capacity: firstMessage(capacity.error) }),
  });
  if (!coach.success || Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  return { ok: true, session: { ...session, coach: coach.data, startsAt: proposedStart.toISOString(), capacity: proposedCapacity } };
}

function firstMessage(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Check this field";
}

const startFormat = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const timeFormat = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export function formatStart(date: Date): string {
  return startFormat.format(date);
}

export function formatEnd(start: Date, end: Date): string {
  return start.toDateString() === end.toDateString() ? timeFormat.format(end) : startFormat.format(end);
}
