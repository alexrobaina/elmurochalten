"use server";
// Panel server actions (AD-3, AD-8, AD-10). Each one checks the session and the mail allowlist, calls a
// features/bookings write (under the lock) and, if it wrote, expires `sheet:bookings` and `sheet:closures` with
// updateTag: the site's widget and the other phone see the change on their next load.
import { refresh, updateTag } from "next/cache";
import { z } from "zod";
import {
  openDay,
  revokeClosure,
  changeStatus,
  closeDay,
  createClosure,
  createPanelBooking,
  releaseTable,
  markArrival,
  changeBooking,
  resolveNotice,
  type NewClosure,
  type PanelChanges,
  type PanelErrorCode,
  type PanelErrorDetail,
  type TableChoice,
  type PanelStatus,
  type PanelResult,
} from "@/features/bookings/panel";
import type { BookingDeps } from "@/features/bookings/service";
import { normalizePhone } from "@/features/bookings/validation";
import { isDate, isTime } from "@/lib/dates";
import { LOCALES } from "@/lib/i18n";
import { log } from "@/lib/log";
import { panelDeps } from "@/lib/panel/data";
import { actionSession } from "@/lib/panel/session";
import { TAGS } from "@/lib/tags";

export type ActionErrorCode = PanelErrorCode | "session_expired";
export type PanelResponse<T> = { ok: true; data: T } | { ok: false; error: ActionErrorCode; detail?: PanelErrorDetail };

/** Changes show up on the next load (AD-10). Outside Next (tests) it does nothing. */
function expireTags(tags: string[]) {
  for (const t of tags) {
    try {
      updateTag(t);
    } catch (error) {
      log({ event: "update_tag_failed", error });
    }
  }
}

async function withSession<T>(fn: (email: string, deps: BookingDeps) => Promise<PanelResult<T>>): Promise<PanelResponse<T>> {
  const s = await actionSession();
  // Expired session: the action is not applied. Config down: error band, never "no access".
  if (s.status === "no_session" || s.status === "no_access") return { ok: false, error: "session_expired" };
  if (s.status === "config_down") return { ok: false, error: "service_unavailable" };
  const deps = await panelDeps();
  if (!deps) return { ok: false, error: "service_unavailable" };
  const r = await fn(s.email, deps);
  if (r.ok) expireTags([TAGS.bookings, TAGS.closures]);
  return r;
}

const cleanText = (max: number) => z.string().trim().min(1).max(max);
const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v ?? "");

const bookingSchema = z.object({
  date: z.string().refine(isDate),
  time: z.string().refine(isTime),
  partySize: z.coerce.number().int().min(1).max(200),
  name: cleanText(80),
  // The team enters numbers from all over the world: with + and country code, or Argentine ones without it.
  phone: z.string().transform((v, ctx) => normalizePhone(v, "es") ?? (ctx.addIssue({ code: "custom", message: "phone" }), z.NEVER)),
  email: z.string().trim().pipe(z.email().max(120)),
  note: optional(500),
});

const tableChoiceSchema = z.object({
  tableIds: z.array(z.string().trim().min(1).max(64)).max(12).optional(),
  force: z.boolean().optional(),
});

function invalidRows(error: z.ZodError) {
  return { ok: false as const, error: "invalid_data" as const, detail: { fields: [...new Set(error.issues.map((i) => String(i.path[0])))] } };
}

const INVALID = { ok: false as const, error: "invalid_data" as const };
/** Actions get whatever the browser sends: short text ids, real booleans, a text reason. */
const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 64;
const validReason = (v: unknown): v is string | undefined => v === undefined || v === null || (typeof v === "string" && v.length <= 120);

export type BookingData = { date: string; time: string; partySize: number | string; name: string; phone: string; email: string; note?: string };

/** New: the `requestId` (the form's ULID) makes a double tap a single booking and a single mail. */
export async function newBookingAction(data: BookingData & { requestId: string; locale: string } & TableChoice) {
  const v = bookingSchema
    .extend({ requestId: z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/), locale: z.enum(LOCALES) })
    .merge(tableChoiceSchema)
    .safeParse(data);
  if (!v.success) return invalidRows(v.error);
  return withSession((_, deps) => createPanelBooking({ ...v.data, note: v.data.note || undefined }, deps));
}

/** Edit (without locale) and Change table. */
export async function editAction(id: string, data: Partial<BookingData> & TableChoice) {
  if (!isId(id)) return INVALID;
  const v = bookingSchema.partial().merge(tableChoiceSchema).safeParse(data);
  if (!v.success) return invalidRows(v.error);
  const changes: PanelChanges = v.data;
  return withSession((_, deps) => changeBooking(id, changes, deps));
}

export async function statusAction(id: string, status: PanelStatus, choice: TableChoice = {}) {
  if (!isId(id) || !["confirmada", "cancelada", "no_vino"].includes(status)) return { ok: false as const, error: "invalid_data" as const };
  const e = tableChoiceSchema.safeParse(choice);
  if (!e.success) return invalidRows(e.error);
  return withSession((_, deps) => changeStatus(id, status, e.data, deps));
}

export async function arrivalAction(id: string, undo: boolean) {
  if (!isId(id) || typeof undo !== "boolean") return INVALID;
  return withSession((_, deps) => markArrival(id, { undo }, deps));
}

export async function releaseAction(id: string, undo: boolean) {
  if (!isId(id) || typeof undo !== "boolean") return INVALID;
  return withSession((_, deps) => releaseTable(id, { undo }, deps));
}

export async function alreadyNotifiedAction(id: string) {
  if (!isId(id)) return INVALID;
  return withSession((_, deps) => resolveNotice(id, deps));
}

export async function closeDayAction(date: string, reason?: string) {
  if (typeof date !== "string" || !isDate(date) || !validReason(reason)) return INVALID;
  return withSession((email, deps) => closeDay(date, reason || undefined, email, deps));
}

export async function openDayAction(date: string) {
  if (typeof date !== "string" || !isDate(date)) return INVALID;
  return withSession((email, deps) => openDay(date, email, deps));
}

export async function closeAction(input: NewClosure) {
  if (!input || typeof input !== "object" || !validReason(input.reason)) return INVALID;
  const text = (v: unknown) => (typeof v === "string" && v.length <= 10 ? v : undefined);
  const b: NewClosure = {
    from: text(input.from) ?? "",
    to: text(input.to) ?? "",
    fromTime: text(input.fromTime),
    toTime: text(input.toTime),
    reason: input.reason || undefined,
  };
  return withSession((email, deps) => createClosure(b, email, deps));
}

export async function openTimesAction(id: string) {
  if (!isId(id)) return INVALID;
  return withSession((_, deps) => revokeClosure(id, deps));
}

/** "Actualizar datos" (Refresh data): expires every sheet and reads again. */
export async function reloadDataAction(): Promise<PanelResponse<{ time: string }>> {
  const s = await actionSession();
  if (s.status === "no_session" || s.status === "no_access") return { ok: false, error: "session_expired" };
  expireTags(Object.values(TAGS));
  try {
    refresh();
  } catch {}
  return { ok: true, data: { time: new Date().toISOString() } };
}

/**
 * The refresh every 60 s and on returning to the tab. It goes through an action (not router.refresh) to renew
 * the session cookie when it has less than 15 days left: pages cannot write cookies.
 */
export async function refreshAction(): Promise<{ ok: boolean; session: boolean }> {
  const s = await actionSession();
  if (s.status === "no_session" || s.status === "no_access") return { ok: false, session: false };
  try {
    refresh();
  } catch {}
  return { ok: true, session: true };
}
