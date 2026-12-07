// Escrituras del panel del equipo en Reservas y Bloqueos (AD-3, AD-5, AD-19, AD-20). Todas toman el mismo candado
// que la web (lock.ts), leen sin caché, validan con las mismas funciones de cupo (tables.ts, AD-4), escriben
// solo las celdas que cambian (AD-14) y mandan los avisos después de soltar el candado (AD-6).
import { ulid } from "ulid";
import { buildConfig } from "@/features/config/service";
import type { Config } from "@/features/config/types";
import { weekday, isDate, isTime, chaltenDate, addDays } from "@/lib/dates";
import type { Locale } from "@/lib/i18n";
import { log } from "@/lib/log";
import { fail } from "@/lib/result";
import { error, isInService, resolveTable, type TableChoice, type PanelFailure, type PanelResult } from "./table-choice";
import { UPDATE_MS, WRITE_MS, notifyAndRecord, withLock, hasTimeToWrite, noticeTable, type BookingDeps } from "./lock";
import { isPast, arrivalTimes } from "./contract";
import { closureCovers, tableIdsOf } from "./tables";
import type { BookingChanges, FullRead } from "./port";
import { conflictOf } from "./board";
import type { Closure, Table, Booking, Snapshot } from "./types";

export { PANEL_ERROR_CODES, isInService, resolveTable, type PanelErrorCode, type PanelErrorDetail, type TableChoice, type PanelFailure, type PanelResult } from "./table-choice";

/** Alta desde el panel: origen panel, sin anticipación, `fecha ≥ hoy`, hora de Horarios. */
export type PanelBookingInput = {
  /** ULID del formulario: es el `id` y se deduplica bajo el candado, como la web. */
  requestId: string;
  date: string;
  time: string;
  partySize: number;
  name: string;
  phone: string;
  email: string;
  locale: Locale;
  note?: string;
} & TableChoice;

/** Lo que cambia `changeBooking` (AD-20): nunca idioma, estado ni marcas de servicio. */
export type PanelChanges = Partial<Pick<Booking, "date" | "time" | "partySize" | "name" | "phone" | "email" | "note">> & TableChoice;

export type NewClosure = { from: string; to: string; fromTime?: string; toTime?: string; reason?: string };

/** Resultado de una operación sobre una reserva. `mailSent` null: esa operación no manda mail. */
export type PanelBookingResult = { booking: Booking; previousTable: string; tableChanged: boolean; mailSent: boolean | null; conflict: boolean };

const clock = (deps: BookingDeps) => (deps.now ?? (() => new Date()))();

const withoutBooking = (l: Snapshot, id: string): Snapshot => ({ tables: l.tables, closures: l.closures, bookings: l.bookings.filter((r) => r.id !== id) });

type Internal<T> = { ok: true; data: T; notice?: { event: "confirmacion" | "modificacion" | "cancelacion"; booking: Booking }; config: Config; tables: Table[] } | PanelFailure;

/**
 * Corre una operación bajo el candado con su lectura sin caché. Candado ocupado: `ocupado_reintentar`. Planilla
 * caída o excepción: `servicio_no_disponible`. El aviso, si lo hay, sale después de soltar el candado.
 */
async function operate<T extends object>(
  deps: BookingDeps,
  event: string,
  fn: (l: FullRead, start: number) => Promise<Internal<T>>,
): Promise<PanelResult<T & { mailSent: boolean | null }>> {
  let r: Awaited<ReturnType<typeof withLock<Internal<T>>>>;
  try {
    r = await withLock<Internal<T>>(deps, async (start) => {
      const read = await deps.repo.readForWrite();
      if (!read.ok) return error("servicio_no_disponible");
      return fn(read.data, start);
    });
  } catch (e) {
    log({ event: `${event}_fallido`, error: e });
    return error("servicio_no_disponible");
  }
  if (!r.acquired) return error("ocupado_reintentar");
  const v = r.value;
  if (!v.ok) {
    if (v.error === "servicio_no_disponible") log({ event: `${event}_fallido` });
    return v;
  }
  log({ event, bookingId: (v.data as { booking?: Booking }).booking?.id });
  let mailSent: boolean | null = null;
  if (v.notice) mailSent = await notifyAndRecord(deps, v.notice.event, v.notice.booking, noticeTable(v.notice.booking, v.tables), v.config);
  return { ok: true, data: { ...v.data, mailSent } };
}

/** Solo las celdas que cambian (AD-14). */
function differences(before: Booking, after: Booking): BookingChanges {
  const fields = ["date", "time", "partySize", "name", "phone", "email", "note", "tableId", "shared", "forced", "arrivedAt", "releasedAt", "reminderSentAt", "status", "noticeError"] as const;
  const changes: Record<string, unknown> = {};
  for (const c of fields) if ((before[c] ?? "") !== (after[c] ?? "")) changes[c] = after[c] ?? "";
  return changes as BookingChanges;
}

/**
 * Escribe la reserva cambiada (solo lo que cambió, más `actualizado_en`) si entra en el presupuesto del candado:
 * relectura de la celda id + escritura (AD-3).
 */
async function save(deps: BookingDeps, start: number, before: Booking, after: Booking): Promise<PanelFailure | null> {
  const changes = differences(before, after);
  if (!Object.keys(changes).length) return null;
  if (!hasTimeToWrite(deps, start, UPDATE_MS)) {
    log({ event: "panel_presupuesto_agotado", bookingId: before.id });
    return error("servicio_no_disponible");
  }
  const written = await deps.repo.updateBooking(before.id, { ...changes, updatedAt: after.updatedAt });
  return written.ok ? null : error("servicio_no_disponible");
}

const isSamePanelRequest = (r: Booking, e: PanelBookingInput) =>
  r.source === "panel" && r.date === e.date && r.time === e.time && r.partySize === e.partySize && r.email.trim().toLowerCase() === e.email.trim().toLowerCase();

/** Datos de la hora y la fecha de una reserva del panel: `fecha ≥ hoy` y una hora de Horarios de ese día. */
function validateDateTime(l: FullRead, date: string, time: string, now: Date): PanelFailure | null {
  const fields = [];
  if (!isDate(date) || date < chaltenDate(now)) fields.push("date");
  else if (!isTime(time) || !arrivalTimes(l.schedules, weekday(date)).includes(time)) fields.push("time");
  return fields.length ? error("datos_invalidos", { fields }) : null;
}

/**
 * createPanelBooking: reserva que llegó por teléfono o WhatsApp. Sin anticipación ni tope de personas; la mesa la
 * propone `assignTable` (canal panel) o la elige el equipo, con forzar. Siempre manda el mail de confirmación.
 */
export async function createPanelBooking(input: PanelBookingInput, deps: BookingDeps): Promise<PanelResult<PanelBookingResult & { isNew: boolean }>> {
  const now = clock(deps);
  return operate(deps, "panel_reserva_creada", async (l, start) => {
    const config = buildConfig(l.config);
    const previous = l.bookings.find((r) => r.id === input.requestId);
    if (previous) {
      // Doble toque o reintento: la misma reserva, sin otro mail.
      if (!isSamePanelRequest(previous, input)) return error("datos_invalidos");
      return { ok: true, data: { booking: previous, previousTable: previous.tableId, tableChanged: false, isNew: false, conflict: false }, config, tables: l.tables };
    }
    const invalid = validateDateTime(l, input.date, input.time, now);
    if (invalid) return invalid;
    const table = resolveTable(input.partySize, input.date, input.time, input, l);
    if (!table.ok) return table;
    if (!hasTimeToWrite(deps, start, WRITE_MS)) return error("servicio_no_disponible");
    const moment = now.toISOString();
    const booking: Booking = {
      id: input.requestId,
      date: input.date,
      time: input.time,
      partySize: input.partySize,
      name: input.name,
      phone: input.phone,
      email: input.email,
      locale: input.locale,
      note: input.note,
      tableId: table.data.tableId,
      shared: table.data.shared,
      forced: table.data.forced,
      status: "confirmada",
      source: "panel",
      createdAt: moment,
      updatedAt: moment,
    };
    const written = await deps.repo.addBooking(booking);
    if (!written.ok) {
      // La fila pudo llegar aunque la respuesta no (timeout): se relee antes de rendirse, como la web.
      const reread = await deps.repo.readForWrite().catch(() => fail("servicio_no_disponible" as const));
      if (!reread.ok || !reread.data.bookings.some((r) => r.id === booking.id)) return error("servicio_no_disponible");
    }
    const data = { booking, previousTable: "", tableChanged: false, isNew: true, conflict: false };
    return { ok: true, data, notice: { event: "confirmacion", booking }, config, tables: l.tables };
  });
}

/**
 * changeBooking (AD-20): cambia fecha, hora, personas, mesa y datos del cliente de una reserva `confirmada`.
 * Si cambian fecha, hora o personas, revalida la mesa actual sin contarse a sí misma y, si no alcanza, asigna otra.
 * Cambiar el día vacía Llegaron, Mesa liberada y el recordatorio. Avisa `modificacion` si cambian fecha, hora o
 * personas. "Cambiar mesa" es esta misma operación con `tableIds`.
 */
export async function changeBooking(id: string, changes: PanelChanges, deps: BookingDeps): Promise<PanelResult<PanelBookingResult>> {
  const now = clock(deps);
  return operate(deps, "panel_reserva_modificada", async (l, start) => {
    const config = buildConfig(l.config);
    const r = l.bookings.find((x) => x.id === id);
    if (!r) return error("no_encontrada");
    if (r.status !== "confirmada") return error("transicion_invalida");
    // Una reserva de un día que ya pasó no se edita (ni se le manda un mail de cambio).
    if (r.date < chaltenDate(now)) return error("fuera_de_servicio");
    const date = changes.date ?? r.date;
    const time = changes.time ?? r.time;
    const partySize = changes.partySize ?? r.partySize;
    const changesDay = date !== r.date;
    const changesAvailability = changesDay || time !== r.time || partySize !== r.partySize;
    const choosesTable = (changes.tableIds ?? []).length > 0 && (changes.tableIds ?? []).join(",") !== tableIdsOf(r).join(",");
    if (changesDay || time !== r.time) {
      const invalid = validateDateTime(l, date, time, now);
      if (invalid) return invalid;
    }
    let table = { tableId: r.tableId, shared: r.shared, forced: r.forced };
    if (changesAvailability || choosesTable || changes.force) {
      const m = resolveTable(partySize, date, time, choosesTable ? changes : { force: changes.force }, withoutBooking(l, id), tableIdsOf(r));
      if (!m.ok) return m;
      table = m.data;
    }
    const after: Booking = {
      ...r,
      date,
      time,
      partySize,
      name: changes.name ?? r.name,
      phone: changes.phone ?? r.phone,
      email: changes.email ?? r.email,
      note: changes.note === undefined ? r.note : changes.note || undefined,
      ...table,
      ...(changesDay ? { arrivedAt: undefined, releasedAt: undefined, reminderSentAt: undefined } : {}),
      updatedAt: now.toISOString(),
    };
    const failed = await save(deps, start, r, after);
    if (failed) return failed;
    const data = { booking: after, previousTable: r.tableId, tableChanged: after.tableId !== r.tableId, conflict: false };
    return changesAvailability ? { ok: true, data, notice: { event: "modificacion", booking: after }, config, tables: l.tables } : { ok: true, data, config, tables: l.tables };
  });
}

export type PanelStatus = "confirmada" | "cancelada" | "no_vino";

/**
 * changeStatus (AD-5): `confirmada → cancelada` (avisa `cancelacion`), `confirmada → no_vino` (hoy o ayer) y
 * `cancelada | no_vino → confirmada` ("Restaurar" y "Sí vino", sin mail): revalida la misma mesa sin contarse a
 * sí misma; si no está libre, `assignTable` con canal panel; si no hay, `sin_cupo` salvo forzar.
 */
export async function changeStatus(id: string, status: PanelStatus, choice: TableChoice, deps: BookingDeps): Promise<PanelResult<PanelBookingResult>> {
  const now = clock(deps);
  return operate(deps, `panel_reserva_${status}`, async (l, start) => {
    const config = buildConfig(l.config);
    const r = l.bookings.find((x) => x.id === id);
    if (!r) return error("no_encontrada");
    let after: Booking = { ...r, status, updatedAt: now.toISOString() };
    if (status === "confirmada") {
      if (r.status === "confirmada") return error("transicion_invalida");
      const m = resolveTable(r.partySize, r.date, r.time, choice, withoutBooking(l, id), tableIdsOf(r));
      if (!m.ok) return m;
      after = { ...after, ...m.data };
    } else {
      if (r.status !== "confirmada") return error("transicion_invalida");
      if (status === "no_vino" && !isInService(r.date, now)) return error("fuera_de_servicio");
    }
    const failed = await save(deps, start, r, after);
    if (failed) return failed;
    const data = { booking: after, previousTable: r.tableId, tableChanged: after.tableId !== r.tableId, conflict: false };
    // Cancelar una reserva que ya pasó (misma regla que isOver de la web) se guarda, pero no se le avisa al cliente.
    const notify = status === "cancelada" && !isPast(r.date, r.time, now, { minutos_anticipacion_min: 0 });
    return notify ? { ok: true, data, notice: { event: "cancelacion", booking: after }, config, tables: l.tables } : { ok: true, data, config, tables: l.tables };
  });
}

/** markArrival (AD-5): "Llegaron" escribe `llego_en`; deshacer la vacía (y también `liberada_en`). */
export async function markArrival(id: string, { undo = false }: { undo?: boolean }, deps: BookingDeps): Promise<PanelResult<PanelBookingResult>> {
  const now = clock(deps);
  return operate(deps, undo ? "panel_llegada_deshecha" : "panel_llegada", async (l, start) => {
    const r = l.bookings.find((x) => x.id === id);
    if (!r) return error("no_encontrada");
    if (r.status !== "confirmada") return error("transicion_invalida");
    if (!isInService(r.date, now)) return error("fuera_de_servicio");
    const after: Booking = undo
      ? { ...r, arrivedAt: undefined, releasedAt: undefined, updatedAt: now.toISOString() }
      : { ...r, arrivedAt: r.arrivedAt ?? now.toISOString(), updatedAt: now.toISOString() };
    const failed = await save(deps, start, r, after);
    if (failed) return failed;
    const conflict = conflictOf(after, { ...l, bookings: l.bookings.map((x) => (x.id === id ? after : x)) }) !== null;
    return { ok: true, data: { booking: after, previousTable: r.tableId, tableChanged: false, conflict }, config: buildConfig(l.config), tables: l.tables };
  });
}

/**
 * releaseTable (AD-5): "Mesa liberada" escribe `liberada_en` y exige `llego_en`. Deshacer ("Volver a ocupar la
 * mesa") la vacía y puede dejar la reserva en conflicto si otra tomó la mesa: se informa en `conflicto`.
 */
export async function releaseTable(id: string, { undo = false }: { undo?: boolean }, deps: BookingDeps): Promise<PanelResult<PanelBookingResult>> {
  const now = clock(deps);
  return operate(deps, undo ? "panel_liberacion_deshecha" : "panel_mesa_liberada", async (l, start) => {
    const r = l.bookings.find((x) => x.id === id);
    if (!r) return error("no_encontrada");
    if (r.status !== "confirmada") return error("transicion_invalida");
    if (!isInService(r.date, now)) return error("fuera_de_servicio");
    if (!undo && !r.arrivedAt) return error("sin_llegada");
    const after: Booking = undo
      ? { ...r, releasedAt: undefined, updatedAt: now.toISOString() }
      : { ...r, releasedAt: r.releasedAt ?? now.toISOString(), updatedAt: now.toISOString() };
    const failed = await save(deps, start, r, after);
    if (failed) return failed;
    const conflict = conflictOf(after, { ...l, bookings: l.bookings.map((x) => (x.id === id ? after : x)) }) !== null;
    return { ok: true, data: { booking: after, previousTable: r.tableId, tableChanged: false, conflict }, config: buildConfig(l.config), tables: l.tables };
  });
}

/** resolveNotice (AD-6): "Ya le avisé" vacía `aviso_error`. */
export async function resolveNotice(id: string, deps: BookingDeps): Promise<PanelResult<PanelBookingResult>> {
  const now = clock(deps);
  return operate(deps, "panel_aviso_resuelto", async (l, start) => {
    const r = l.bookings.find((x) => x.id === id);
    if (!r) return error("no_encontrada");
    const after: Booking = { ...r, noticeError: undefined, updatedAt: now.toISOString() };
    const failed = await save(deps, start, r, after);
    if (failed) return failed;
    return { ok: true, data: { booking: after, previousTable: r.tableId, tableChanged: false, conflict: false }, config: buildConfig(l.config), tables: l.tables };
  });
}

// ── Bloqueos (AD-19) ─────────────────────────────────────────────────────────────────────────────────────

export type ClosureResult = { closures: Closure[]; revoked: string[]; affected: Booking[] };

const wholeDay = (b: Closure) => !b.fromTime && !b.toTime;

/** Reservas `confirmada` que un bloqueo deja en un día u horario cerrado (pasan a Avisos; nada se cancela solo). */
const affectedBy = (b: Pick<Closure, "from" | "to" | "fromTime" | "toTime">, bookings: Booking[]) =>
  bookings.filter((r) => r.status === "confirmada" && closureCovers({ ...b, id: "", status: "activo" }, r.date, r.time));

async function writeClosures(deps: BookingDeps, start: number, add: Closure[], revoke: string[]): Promise<PanelFailure | null> {
  if (!add.length && !revoke.length) return null;
  // Una sola escritura: con anulaciones, relectura de las celdas id + escritura; si no, solo la escritura.
  if (!hasTimeToWrite(deps, start, revoke.length ? UPDATE_MS : WRITE_MS)) {
    log({ event: "panel_presupuesto_agotado", sheet: "Bloqueos" });
    return error("servicio_no_disponible");
  }
  const r = await deps.repo.writeClosures({ add, revoke });
  return r.ok ? null : error("servicio_no_disponible");
}

function validateClosure(b: NewClosure, now: Date): PanelFailure | null {
  const fields: string[] = [];
  if (!isDate(b.from) || b.from < chaltenDate(now)) fields.push("from");
  if (!isDate(b.to) || b.to < b.from) fields.push("to");
  const withTimes = Boolean(b.fromTime || b.toTime);
  if (withTimes && (!isTime(b.fromTime) || !isTime(b.toTime) || (b.fromTime as string) >= (b.toTime as string))) fields.push("times");
  return fields.length ? error("datos_invalidos", { fields }) : null;
}

const newClosure = (b: NewClosure, createdBy: string, now: Date): Closure => ({
  id: ulid(now.getTime()),
  from: b.from,
  to: b.to,
  fromTime: b.fromTime || undefined,
  toTime: b.toTime || undefined,
  reason: b.reason?.trim() || undefined,
  status: "activo",
  createdBy,
  createdAt: now.toISOString(),
});

/** createClosure: cerrar varios días o unas horas. Uno igual y activo no se repite. */
export async function createClosure(input: NewClosure, createdBy: string, deps: BookingDeps): Promise<PanelResult<ClosureResult>> {
  const now = clock(deps);
  return operate(deps, "panel_bloqueo_creado", async (l, start) => {
    const invalid = validateClosure(input, now);
    if (invalid) return invalid;
    const config = buildConfig(l.config);
    const equal = l.closures.find(
      (b) => b.status === "activo" && b.from === input.from && b.to === input.to && (b.fromTime ?? "") === (input.fromTime ?? "") && (b.toTime ?? "") === (input.toTime ?? ""),
    );
    const affected = affectedBy(input, l.bookings);
    if (equal) return { ok: true, data: { closures: [], revoked: [], affected }, config, tables: l.tables };
    const b = newClosure(input, createdBy, now);
    const failed = await writeClosures(deps, start, [b], []);
    if (failed) return failed;
    return { ok: true, data: { closures: [b], revoked: [], affected }, config, tables: l.tables };
  });
}

/** revokeClosure: "Abrir estas horas" (o cualquier bloqueo). Si ya está anulado, no hace nada. */
export async function revokeClosure(id: string, deps: BookingDeps): Promise<PanelResult<ClosureResult>> {
  return operate(deps, "panel_bloqueo_anulado", async (l, start) => {
    const b = l.closures.find((x) => x.id === id);
    if (!b) return error("no_encontrada");
    const config = buildConfig(l.config);
    if (b.status !== "activo") return { ok: true, data: { closures: [], revoked: [], affected: [] }, config, tables: l.tables };
    const failed = await writeClosures(deps, start, [], [id]);
    if (failed) return failed;
    return { ok: true, data: { closures: [], revoked: [id], affected: [] }, config, tables: l.tables };
  });
}

/** closeDay (AD-19): idempotente; si un bloqueo activo de día entero ya lo cubre, no crea otro. */
export async function closeDay(date: string, reason: string | undefined, createdBy: string, deps: BookingDeps): Promise<PanelResult<ClosureResult>> {
  const now = clock(deps);
  return operate(deps, "panel_dia_cerrado", async (l, start) => {
    const invalid = validateClosure({ from: date, to: date }, now);
    if (invalid) return invalid;
    const config = buildConfig(l.config);
    const affected = affectedBy({ from: date, to: date }, l.bookings);
    if (l.closures.some((b) => wholeDay(b) && closureCovers(b, date))) return { ok: true, data: { closures: [], revoked: [], affected }, config, tables: l.tables };
    const b = newClosure({ from: date, to: date, reason }, createdBy, now);
    const failed = await writeClosures(deps, start, [b], []);
    if (failed) return failed;
    return { ok: true, data: { closures: [b], revoked: [], affected }, config, tables: l.tables };
  });
}

/**
 * openDay (AD-19): anula los bloqueos activos de día entero que cubren la fecha y, en la misma escritura, recrea
 * como bloqueos nuevos los tramos del rango que quedan antes y después. Las horas cerradas de ese día no se tocan.
 */
export async function openDay(date: string, createdBy: string, deps: BookingDeps): Promise<PanelResult<ClosureResult>> {
  const now = clock(deps);
  return operate(deps, "panel_dia_abierto", async (l, start) => {
    if (!isDate(date)) return error("datos_invalidos", { fields: ["date"] });
    const config = buildConfig(l.config);
    const cover = l.closures.filter((b) => wholeDay(b) && closureCovers(b, date));
    const segments: Closure[] = cover.flatMap((b) => {
      const rest = (from: string, to: string) => ({ ...newClosure({ from, to, reason: b.reason }, b.createdBy ?? createdBy, now), id: ulid() });
      return [...(b.from < date ? [rest(b.from, addDays(date, -1))] : []), ...(b.to > date ? [rest(addDays(date, 1), b.to)] : [])];
    });
    const revoked = cover.map((b) => b.id);
    const failed = await writeClosures(deps, start, segments, revoked);
    if (failed) return failed;
    return { ok: true, data: { closures: segments, revoked, affected: [] }, config, tables: l.tables };
  });
}
