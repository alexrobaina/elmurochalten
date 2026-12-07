"use server";
// Server actions del panel (AD-3, AD-8, AD-10). Cada una verifica la sesión y la lista de mails, llama a una
// escritura de features/bookings (bajo el candado) y, si escribió, vence `hoja:reservas` y `hoja:bloqueos` con
// updateTag: el widget de la web y el otro celular ven el cambio en su próxima carga.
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
import { depsPanel } from "@/lib/panel/data";
import { actionSession } from "@/lib/panel/session";
import { TAGS } from "@/lib/tags";

export type ActionErrorCode = PanelErrorCode | "sesion_vencida";
export type PanelResponse<T> = { ok: true; data: T } | { ok: false; error: ActionErrorCode; detail?: PanelErrorDetail };

/** Lo que cambió se ve en la próxima carga (AD-10). Fuera de Next (tests) no hace nada. */
function expireTags(tags: string[]) {
  for (const t of tags) {
    try {
      updateTag(t);
    } catch (error) {
      log({ event: "update_tag_fallido", error });
    }
  }
}

async function withSession<T>(fn: (email: string, deps: BookingDeps) => Promise<PanelResult<T>>): Promise<PanelResponse<T>> {
  const s = await actionSession();
  // Sesión vencida: la acción no se aplica. Config caída: banda de error, nunca "sin acceso".
  if (s.status === "sin_sesion" || s.status === "sin_acceso") return { ok: false, error: "sesion_vencida" };
  if (s.status === "config_caida") return { ok: false, error: "servicio_no_disponible" };
  const deps = await depsPanel();
  if (!deps) return { ok: false, error: "servicio_no_disponible" };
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
  // El equipo carga números de todo el mundo: con + y código de país, o argentinos sin él.
  phone: z.string().transform((v, ctx) => normalizePhone(v, "es") ?? (ctx.addIssue({ code: "custom", message: "phone" }), z.NEVER)),
  email: z.string().trim().pipe(z.email().max(120)),
  note: optional(500),
});

const tableChoiceSchema = z.object({
  tableIds: z.array(z.string().trim().min(1).max(64)).max(12).optional(),
  force: z.boolean().optional(),
});

function invalidRows(error: z.ZodError) {
  return { ok: false as const, error: "datos_invalidos" as const, detail: { fields: [...new Set(error.issues.map((i) => String(i.path[0])))] } };
}

const INVALID = { ok: false as const, error: "datos_invalidos" as const };
/** Las acciones reciben lo que mande el navegador: ids de texto cortos, booleanos de verdad, motivo de texto. */
const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 64;
const validReason = (v: unknown): v is string | undefined => v === undefined || v === null || (typeof v === "string" && v.length <= 120);

export type BookingData = { date: string; time: string; partySize: number | string; name: string; phone: string; email: string; note?: string };

/** Nueva: la `clave` (ULID del formulario) hace que un doble toque sea una sola reserva y un solo mail. */
export async function newBookingAction(data: BookingData & { requestId: string; locale: string } & TableChoice) {
  const v = bookingSchema
    .extend({ requestId: z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/), locale: z.enum(LOCALES) })
    .merge(tableChoiceSchema)
    .safeParse(data);
  if (!v.success) return invalidRows(v.error);
  return withSession((_, deps) => createPanelBooking({ ...v.data, note: v.data.note || undefined }, deps));
}

/** Editar (sin idioma) y Cambiar mesa. */
export async function editAction(id: string, data: Partial<BookingData> & TableChoice) {
  if (!isId(id)) return INVALID;
  const v = bookingSchema.partial().merge(tableChoiceSchema).safeParse(data);
  if (!v.success) return invalidRows(v.error);
  const changes: PanelChanges = v.data;
  return withSession((_, deps) => changeBooking(id, changes, deps));
}

export async function statusAction(id: string, status: PanelStatus, choice: TableChoice = {}) {
  if (!isId(id) || !["confirmada", "cancelada", "no_vino"].includes(status)) return { ok: false as const, error: "datos_invalidos" as const };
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

/** "Actualizar datos": vence todas las hojas y vuelve a leer. */
export async function reloadDataAction(): Promise<PanelResponse<{ time: string }>> {
  const s = await actionSession();
  if (s.status === "sin_sesion" || s.status === "sin_acceso") return { ok: false, error: "sesion_vencida" };
  expireTags(Object.values(TAGS));
  try {
    refresh();
  } catch {}
  return { ok: true, data: { time: new Date().toISOString() } };
}

/**
 * El refresco de cada 60 s y al volver a la pestaña. Pasa por una acción (y no por router.refresh) para renovar
 * la cookie de sesión si le quedan menos de 15 días: las páginas no pueden escribir cookies.
 */
export async function refreshAction(): Promise<{ ok: boolean; session: boolean }> {
  const s = await actionSession();
  if (s.status === "sin_sesion" || s.status === "sin_acceso") return { ok: false, session: false };
  try {
    refresh();
  } catch {}
  return { ok: true, session: true };
}
