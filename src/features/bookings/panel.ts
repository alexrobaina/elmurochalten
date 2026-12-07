// The team panel's writes to Reservas and Bloqueos (AD-3, AD-5, AD-19, AD-20). All take the same lock
// as the web (lock.ts), read uncached, validate with the same availability functions (tables.ts, AD-4), write
// only the cells that change (AD-14) and send notices after releasing the lock (AD-6).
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

/** New booking from the panel: source panel, no lead time, `date ≥ today`, a Horarios time. */
export type PanelBookingInput = {
  /** The form's ULID: it is the `id` and is deduplicated under the lock, like the web. */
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

/** What `changeBooking` changes (AD-20): never locale, status or service marks. */
export type PanelChanges = Partial<Pick<Booking, "date" | "time" | "partySize" | "name" | "phone" | "email" | "note">> & TableChoice;

export type NewClosure = { from: string; to: string; fromTime?: string; toTime?: string; reason?: string };

/** Result of an operation on a booking. `mailSent` null: that operation sends no mail. */
export type PanelBookingResult = { booking: Booking; previousTable: string; tableChanged: boolean; mailSent: boolean | null; conflict: boolean };

const clock = (deps: BookingDeps) => (deps.now ?? (() => new Date()))();

const withoutBooking = (l: Snapshot, id: string): Snapshot => ({ tables: l.tables, closures: l.closures, bookings: l.bookings.filter((r) => r.id !== id) });

type Internal<T> = { ok: true; data: T; notice?: { event: "confirmacion" | "modificacion" | "cancelacion"; booking: Booking }; config: Config; tables: Table[] } | PanelFailure;

/**
 * Runs an operation under the lock with its uncached read. Lock busy: `busy_retry`. Spreadsheet
 * down or exception: `service_unavailable`. The notice, if any, goes out after releasing the lock.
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
      if (!read.ok) return error("service_unavailable");
      return fn(read.data, start);
    });
  } catch (e) {
    log({ event: `${event}_failed`, error: e });
    return error("service_unavailable");
  }
  if (!r.acquired) return error("busy_retry");
  const v = r.value;
  if (!v.ok) {
    if (v.error === "service_unavailable") log({ event: `${event}_failed` });
    return v;
  }
  log({ event, bookingId: (v.data as { booking?: Booking }).booking?.id });
  let mailSent: boolean | null = null;
  if (v.notice) mailSent = await notifyAndRecord(deps, v.notice.event, v.notice.booking, noticeTable(v.notice.booking, v.tables), v.config);
  return { ok: true, data: { ...v.data, mailSent } };
}

/** Only the cells that change (AD-14). */
function differences(before: Booking, after: Booking): BookingChanges {
  const fields = ["date", "time", "partySize", "name", "phone", "email", "note", "tableId", "shared", "forced", "arrivedAt", "releasedAt", "reminderSentAt", "status", "noticeError"] as const;
  const changes: Record<string, unknown> = {};
  for (const c of fields) if ((before[c] ?? "") !== (after[c] ?? "")) changes[c] = after[c] ?? "";
  return changes as BookingChanges;
}

/**
 * Writes the changed booking (only what changed, plus `updatedAt`) if it fits in the lock budget:
 * reread of the id cell + write (AD-3).
 */
async function save(deps: BookingDeps, start: number, before: Booking, after: Booking): Promise<PanelFailure | null> {
  const changes = differences(before, after);
  if (!Object.keys(changes).length) return null;
  if (!hasTimeToWrite(deps, start, UPDATE_MS)) {
    log({ event: "panel_budget_exhausted", bookingId: before.id });
    return error("service_unavailable");
  }
  const written = await deps.repo.updateBooking(before.id, { ...changes, updatedAt: after.updatedAt });
  return written.ok ? null : error("service_unavailable");
}

const isSamePanelRequest = (r: Booking, e: PanelBookingInput) =>
  r.source === "panel" && r.date === e.date && r.time === e.time && r.partySize === e.partySize && r.email.trim().toLowerCase() === e.email.trim().toLowerCase();

/** Date and time checks for a panel booking: `date ≥ today` and a Horarios time for that day. */
function validateDateTime(l: FullRead, date: string, time: string, now: Date): PanelFailure | null {
  const fields = [];
  if (!isDate(date) || date < chaltenDate(now)) fields.push("date");
  else if (!isTime(time) || !arrivalTimes(l.schedules, weekday(date)).includes(time)) fields.push("time");
  return fields.length ? error("invalid_data", { fields }) : null;
}

/**
 * createPanelBooking: a booking that came in by phone or WhatsApp. No lead time or party-size cap; the table is
 * suggested by `assignTable` (panel channel) or chosen by the team, with force. Always sends the confirmation mail.
 */
export async function createPanelBooking(input: PanelBookingInput, deps: BookingDeps): Promise<PanelResult<PanelBookingResult & { isNew: boolean }>> {
  const now = clock(deps);
  return operate(deps, "panel_booking_created", async (l, start) => {
    const config = buildConfig(l.config);
    const previous = l.bookings.find((r) => r.id === input.requestId);
    if (previous) {
      // Double tap or retry: the same booking, no second mail.
      if (!isSamePanelRequest(previous, input)) return error("invalid_data");
      return { ok: true, data: { booking: previous, previousTable: previous.tableId, tableChanged: false, isNew: false, conflict: false }, config, tables: l.tables };
    }
    const invalid = validateDateTime(l, input.date, input.time, now);
    if (invalid) return invalid;
    const table = resolveTable(input.partySize, input.date, input.time, input, l);
    if (!table.ok) return table;
    if (!hasTimeToWrite(deps, start, WRITE_MS)) return error("service_unavailable");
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
      // The row may have landed even if the response did not (timeout): reread before giving up, like the web.
      const reread = await deps.repo.readForWrite().catch(() => fail("service_unavailable" as const));
      if (!reread.ok || !reread.data.bookings.some((r) => r.id === booking.id)) return error("service_unavailable");
    }
    const data = { booking, previousTable: "", tableChanged: false, isNew: true, conflict: false };
    return { ok: true, data, notice: { event: "confirmacion", booking }, config, tables: l.tables };
  });
}

/**
 * changeBooking (AD-20): changes date, time, party size, table and customer details of a `confirmada` booking.
 * If date, time or party size change, it rechecks the current table without counting itself and, if it no longer fits, assigns another.
 * Changing the day clears Arrived, Released and the reminder. Sends `modificacion` if date, time or
 * party size change. "Cambiar mesa" is this same operation with `tableIds`.
 */
export async function changeBooking(id: string, changes: PanelChanges, deps: BookingDeps): Promise<PanelResult<PanelBookingResult>> {
  const now = clock(deps);
  return operate(deps, "panel_booking_changed", async (l, start) => {
    const config = buildConfig(l.config);
    const r = l.bookings.find((x) => x.id === id);
    if (!r) return error("not_found");
    if (r.status !== "confirmada") return error("invalid_transition");
    // A booking on a past day is not edited (nor sent a change mail).
    if (r.date < chaltenDate(now)) return error("outside_service");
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
 * changeStatus (AD-5): `confirmada → cancelada` (sends `cancelacion`), `confirmada → no_vino` (today or yesterday) and
 * `cancelada | no_vino → confirmada` ("Restaurar" and "Sí vino", no mail): rechecks the same table without counting
 * itself; if it is not free, `assignTable` with the panel channel; if none, `no_availability` unless forced.
 */
export async function changeStatus(id: string, status: PanelStatus, choice: TableChoice, deps: BookingDeps): Promise<PanelResult<PanelBookingResult>> {
  const now = clock(deps);
  return operate(deps, `panel_booking_${status}`, async (l, start) => {
    const config = buildConfig(l.config);
    const r = l.bookings.find((x) => x.id === id);
    if (!r) return error("not_found");
    let after: Booking = { ...r, status, updatedAt: now.toISOString() };
    if (status === "confirmada") {
      if (r.status === "confirmada") return error("invalid_transition");
      const m = resolveTable(r.partySize, r.date, r.time, choice, withoutBooking(l, id), tableIdsOf(r));
      if (!m.ok) return m;
      after = { ...after, ...m.data };
    } else {
      if (r.status !== "confirmada") return error("invalid_transition");
      if (status === "no_vino" && !isInService(r.date, now)) return error("outside_service");
    }
    const failed = await save(deps, start, r, after);
    if (failed) return failed;
    const data = { booking: after, previousTable: r.tableId, tableChanged: after.tableId !== r.tableId, conflict: false };
    // Cancelling a booking that is already past (same rule as the web's isOver) is saved, but the customer is not notified.
    const notify = status === "cancelada" && !isPast(r.date, r.time, now, { minutos_anticipacion_min: 0 });
    return notify ? { ok: true, data, notice: { event: "cancelacion", booking: after }, config, tables: l.tables } : { ok: true, data, config, tables: l.tables };
  });
}

/** markArrival (AD-5): "Llegaron" writes `arrivedAt`; undo clears it (and `releasedAt` too). */
export async function markArrival(id: string, { undo = false }: { undo?: boolean }, deps: BookingDeps): Promise<PanelResult<PanelBookingResult>> {
  const now = clock(deps);
  return operate(deps, undo ? "panel_arrival_undone" : "panel_arrival", async (l, start) => {
    const r = l.bookings.find((x) => x.id === id);
    if (!r) return error("not_found");
    if (r.status !== "confirmada") return error("invalid_transition");
    if (!isInService(r.date, now)) return error("outside_service");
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
 * releaseTable (AD-5): "Mesa liberada" writes `releasedAt` and requires `arrivedAt`. Undo ("Volver a ocupar la
 * mesa") clears it and may leave the booking in conflict if another took the table: reported in `conflict`.
 */
export async function releaseTable(id: string, { undo = false }: { undo?: boolean }, deps: BookingDeps): Promise<PanelResult<PanelBookingResult>> {
  const now = clock(deps);
  return operate(deps, undo ? "panel_release_undone" : "panel_table_released", async (l, start) => {
    const r = l.bookings.find((x) => x.id === id);
    if (!r) return error("not_found");
    if (r.status !== "confirmada") return error("invalid_transition");
    if (!isInService(r.date, now)) return error("outside_service");
    if (!undo && !r.arrivedAt) return error("no_arrival");
    const after: Booking = undo
      ? { ...r, releasedAt: undefined, updatedAt: now.toISOString() }
      : { ...r, releasedAt: r.releasedAt ?? now.toISOString(), updatedAt: now.toISOString() };
    const failed = await save(deps, start, r, after);
    if (failed) return failed;
    const conflict = conflictOf(after, { ...l, bookings: l.bookings.map((x) => (x.id === id ? after : x)) }) !== null;
    return { ok: true, data: { booking: after, previousTable: r.tableId, tableChanged: false, conflict }, config: buildConfig(l.config), tables: l.tables };
  });
}

/** resolveNotice (AD-6): "Ya le avisé" clears `aviso_error`. */
export async function resolveNotice(id: string, deps: BookingDeps): Promise<PanelResult<PanelBookingResult>> {
  const now = clock(deps);
  return operate(deps, "panel_notice_resolved", async (l, start) => {
    const r = l.bookings.find((x) => x.id === id);
    if (!r) return error("not_found");
    const after: Booking = { ...r, noticeError: undefined, updatedAt: now.toISOString() };
    const failed = await save(deps, start, r, after);
    if (failed) return failed;
    return { ok: true, data: { booking: after, previousTable: r.tableId, tableChanged: false, conflict: false }, config: buildConfig(l.config), tables: l.tables };
  });
}

// ── Closures (AD-19) ────────────────────────────────────────────────────────────────────────────────────

export type ClosureResult = { closures: Closure[]; revoked: string[]; affected: Booking[] };

const wholeDay = (b: Closure) => !b.fromTime && !b.toTime;

/** `confirmada` bookings that a closure leaves on a closed day or time (they go to Notices; nothing is cancelled automatically). */
const affectedBy = (b: Pick<Closure, "from" | "to" | "fromTime" | "toTime">, bookings: Booking[]) =>
  bookings.filter((r) => r.status === "confirmada" && closureCovers({ ...b, id: "", status: "activo" }, r.date, r.time));

async function writeClosures(deps: BookingDeps, start: number, add: Closure[], revoke: string[]): Promise<PanelFailure | null> {
  if (!add.length && !revoke.length) return null;
  // A single write: with revocations, reread of the id cells + write; otherwise just the write.
  if (!hasTimeToWrite(deps, start, revoke.length ? UPDATE_MS : WRITE_MS)) {
    log({ event: "panel_budget_exhausted", sheet: "Bloqueos" });
    return error("service_unavailable");
  }
  const r = await deps.repo.writeClosures({ add, revoke });
  return r.ok ? null : error("service_unavailable");
}

function validateClosure(b: NewClosure, now: Date): PanelFailure | null {
  const fields: string[] = [];
  if (!isDate(b.from) || b.from < chaltenDate(now)) fields.push("from");
  if (!isDate(b.to) || b.to < b.from) fields.push("to");
  const withTimes = Boolean(b.fromTime || b.toTime);
  if (withTimes && (!isTime(b.fromTime) || !isTime(b.toTime) || (b.fromTime as string) >= (b.toTime as string))) fields.push("times");
  return fields.length ? error("invalid_data", { fields }) : null;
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

/** createClosure: close several days or some hours. An identical active one is not duplicated. */
export async function createClosure(input: NewClosure, createdBy: string, deps: BookingDeps): Promise<PanelResult<ClosureResult>> {
  const now = clock(deps);
  return operate(deps, "panel_closure_created", async (l, start) => {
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

/** revokeClosure: "Abrir estas horas" (or any closure). If already revoked, does nothing. */
export async function revokeClosure(id: string, deps: BookingDeps): Promise<PanelResult<ClosureResult>> {
  return operate(deps, "panel_closure_revoked", async (l, start) => {
    const b = l.closures.find((x) => x.id === id);
    if (!b) return error("not_found");
    const config = buildConfig(l.config);
    if (b.status !== "activo") return { ok: true, data: { closures: [], revoked: [], affected: [] }, config, tables: l.tables };
    const failed = await writeClosures(deps, start, [], [id]);
    if (failed) return failed;
    return { ok: true, data: { closures: [], revoked: [id], affected: [] }, config, tables: l.tables };
  });
}

/** closeDay (AD-19): idempotent; if an active whole-day closure already covers it, does not create another. */
export async function closeDay(date: string, reason: string | undefined, createdBy: string, deps: BookingDeps): Promise<PanelResult<ClosureResult>> {
  const now = clock(deps);
  return operate(deps, "panel_day_closed", async (l, start) => {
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
 * openDay (AD-19): revokes the active whole-day closures covering the date and, in the same write, recreates
 * the parts of the range before and after it as new closures. That day's closed hours are left untouched.
 */
export async function openDay(date: string, createdBy: string, deps: BookingDeps): Promise<PanelResult<ClosureResult>> {
  const now = clock(deps);
  return operate(deps, "panel_day_opened", async (l, start) => {
    if (!isDate(date)) return error("invalid_data", { fields: ["date"] });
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
