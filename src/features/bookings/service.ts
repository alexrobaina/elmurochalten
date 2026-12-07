// Booking service (AD-3, AD-5, AD-6, AD-15). The web's writes to Reservas: createBooking,
// cancelBooking and the `aviso_error` mark. All under the lock `lock:<env>:reservas` (lock.ts),
// with an uncached read, an 8 s budget and notices after releasing the lock. The panel's are in panel.ts.
import { buildConfig } from "@/features/config/service";
import type { Config } from "@/features/config/types";
import { weekday } from "@/lib/dates";
import { log } from "@/lib/log";
import { fail, ok, type Result } from "@/lib/result";
import { isPast, arrivalTimes, bookingWindow, type BookingErrorCode, type BookingInput, type AvailabilityByPartySize } from "./contract";
import { UPDATE_MS, notifyAndRecord, withLock, hasTimeToWrite, noticeTable, type BookingDeps } from "./lock";
import { cancelLink, isValidSignature } from "./link";
import { assignTable, isClosed, availabilityByPartySize } from "./tables";
import type { FullRead } from "./port";
import type { Table, Booking, Snapshot } from "./types";

export { lockKey, WRITE_MS, BUDGET_MS, LOCK_TTL_MS, type BookingDeps } from "./lock";

/** What the server knows about a created booking; the action builds the ticket without the table number. */
export type CreatedBooking = {
  booking: Booking;
  shared: boolean;
  /** Photo key of the shared table. */
  photo?: string;
  cancelLink: string;
};

export type BookingFailure = { ok: false; error: BookingErrorCode; availability?: AvailabilityByPartySize; photo?: string };

/** A retry with the same requestId is the same request: same day, time, party size and email, and still confirmed. */
const isSameRequest = (r: Booking, e: BookingInput) =>
  r.status === "confirmada" && r.date === e.date && r.time === e.time && r.partySize === e.partySize && r.email.trim().toLowerCase() === e.email.trim().toLowerCase();

function availabilityFor(read: FullRead, config: Config, now: Date): AvailabilityByPartySize {
  const snapshot: Snapshot = { tables: read.tables, bookings: read.bookings, closures: read.closures };
  return availabilityByPartySize({ schedules: read.schedules, config, now, snapshot });
}

/**
 * createBooking(input) (AD-15). Inside the lock: uncached read, deduplication by `requestId`, window,
 * closures, assignTable and write, in 8 s at most. The mail goes out after releasing the lock.
 */
export async function createBooking(input: BookingInput, deps: BookingDeps): Promise<{ ok: true; data: CreatedBooking } | BookingFailure> {
  const now = (deps.now ?? (() => new Date()))();
  type Internal = { ok: true; data: CreatedBooking; isNew: boolean; config: Config; tables: Table[] } | BookingFailure;

  let result: Awaited<ReturnType<typeof withLock<Internal>>>;
  try {
    result = await withLock<Internal>(deps, async (start) => {
      const read = await deps.repo.readForWrite();
      if (!read.ok) return { ok: false, error: "service_unavailable" };
      const l = read.data;
      const config = buildConfig(l.config);
      const created = (booking: Booking, photo?: string): CreatedBooking => ({
        booking,
        shared: booking.shared,
        photo,
        cancelLink: cancelLink(booking, { secret: deps.secret, base: deps.base }),
      });

      // Retry with the same requestId: if it is the same request, the booking exists and the same ticket is returned
      // (no second mail). If the data does not match, nothing about that booking is returned.
      const previous = l.bookings.find((r) => r.id === input.requestId);
      if (previous) {
        if (!isSameRequest(previous, input)) return { ok: false, error: "invalid_data" };
        return { ok: true, data: created(previous, noticeTable(previous, l.tables).photo), isNew: false, config, tables: l.tables };
      }

      if (input.partySize > config.max_personas_reserva) return { ok: false, error: "large_group" };
      const { from, to } = bookingWindow(now, config);
      const outsideWindow =
        input.date < from ||
        input.date > to ||
        !arrivalTimes(l.schedules, weekday(input.date)).includes(input.time) ||
        isPast(input.date, input.time, now, config) ||
        isClosed(l.closures, input.date, input.time);
      if (outsideWindow) return { ok: false, error: "outside_window", availability: availabilityFor(l, config, now) };

      const assigned = assignTable(input.partySize, input.date, input.time, "web", l);
      if (!assigned.ok) {
        if (assigned.error === "large_group") return { ok: false, error: "large_group" };
        return { ok: false, error: "no_availability", availability: availabilityFor(l, config, now) };
      }
      const table = assigned.data;
      if (table.shared && !input.acceptShared) return { ok: false, error: "shared_only", photo: table.photo, availability: availabilityFor(l, config, now) };

      // If the read took too long, the lock could expire during the write: abort beforehand (AD-3).
      if (!hasTimeToWrite(deps, start)) {
        log({ event: "booking_budget_exhausted", bookingId: input.requestId });
        return { ok: false, error: "service_unavailable" };
      }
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
        tableId: table.id,
        shared: table.shared,
        forced: false,
        status: "confirmada",
        source: "web",
        createdAt: moment,
        updatedAt: moment,
      };
      const written = await deps.repo.addBooking(booking);
      if (!written.ok) {
        // The write may have reached the spreadsheet even if the response did not (timeout): reread before giving up.
        const reread = await deps.repo.readForWrite().catch(() => fail("service_unavailable" as const));
        const saved = reread.ok ? reread.data.bookings.find((r) => r.id === input.requestId) : undefined;
        if (!saved) return { ok: false, error: "service_unavailable" };
        log({ event: "booking_written_without_response", bookingId: input.requestId });
        return { ok: true, data: created(saved, table.shared ? table.photo : undefined), isNew: true, config, tables: l.tables };
      }
      return { ok: true, data: created(booking, table.shared ? table.photo : undefined), isNew: true, config, tables: l.tables };
    });
  } catch (error) {
    log({ event: "booking_failed", bookingId: input.requestId, error });
    return { ok: false, error: "service_unavailable" };
  }

  if (!result.acquired) {
    log({ event: "booking_lock_busy", bookingId: input.requestId });
    return { ok: false, error: "busy_retry" };
  }
  const r = result.value;
  if (!r.ok) {
    if (r.error !== "no_availability" && r.error !== "shared_only") log({ event: "booking_rejected", bookingId: input.requestId, error: r.error });
    return r;
  }
  log({ event: r.isNew ? "booking_created" : "booking_repeated", bookingId: r.data.booking.id });
  if (r.isNew) await notifyAndRecord(deps, "confirmacion", r.data.booking, noticeTable(r.data.booking, r.tables), r.config);
  return { ok: true, data: r.data };
}

export type CancelError = "invalid_link" | "already_cancelled" | "past" | "busy_retry" | "service_unavailable";

/** The booking is over: `no_vino`, or its time is before now. */
export const isOver = (r: Booking, now: Date) => r.status === "no_vino" || isPast(r.date, r.time, now, { minutos_anticipacion_min: 0 });

/**
 * cancelBooking (AD-5): `confirmada → cancelada` by the customer, via the booking page POST.
 * Frees the table (a cancelled booking does not occupy) and sends the cancellation mail after releasing the lock.
 */
export async function cancelBooking(id: string, signature: string, deps: BookingDeps): Promise<Result<Booking, CancelError>> {
  if (!isValidSignature(id, signature, deps.secret)) return fail("invalid_link");
  const now = (deps.now ?? (() => new Date()))();
  type Internal = { ok: true; data: Booking; config: Config; tables: Table[] } | { ok: false; error: CancelError };
  let result: Awaited<ReturnType<typeof withLock<Internal>>>;
  try {
    result = await withLock<Internal>(deps, async (start) => {
      const read = await deps.repo.readForWrite();
      if (!read.ok) return fail("service_unavailable");
      const booking = read.data.bookings.find((r) => r.id === id);
      if (!booking) return fail("invalid_link");
      if (booking.status === "cancelada") return fail("already_cancelled");
      if (isOver(booking, now)) return fail("past");
      if (!hasTimeToWrite(deps, start, UPDATE_MS)) return fail("service_unavailable");
      const changes = { status: "cancelada" as const, updatedAt: now.toISOString() };
      const written = await deps.repo.updateBooking(id, changes);
      if (!written.ok) return fail("service_unavailable");
      return { ok: true, data: { ...booking, ...changes }, config: buildConfig(read.data.config), tables: read.data.tables };
    });
  } catch (error) {
    log({ event: "cancellation_failed", bookingId: id, error });
    return fail("service_unavailable");
  }
  if (!result.acquired) return fail("busy_retry");
  const r = result.value;
  if (!r.ok) return r;
  log({ event: "booking_cancelled", bookingId: id });
  await notifyAndRecord(deps, "cancelacion", r.data, noticeTable(r.data, r.tables), r.config);
  return ok(r.data);
}

export type BookingView =
  | { status: "invalid" }
  | { status: "error" }
  | { status: "active" | "cancelled" | "past"; booking: Booking; photo?: string };

/** The booking page (GET): only displays, never changes anything. */
export async function viewBooking(id: string, signature: string, deps: Pick<BookingDeps, "repo" | "secret" | "now">): Promise<BookingView> {
  if (!isValidSignature(id, signature, deps.secret)) return { status: "invalid" };
  let read: Result<Snapshot, "service_unavailable"> = await deps.repo.readSnapshot().catch(() => fail("service_unavailable" as const));
  if (!read.ok) return { status: "error" };
  // The signature is valid but the cached read may predate the booking (link opened right away):
  // read uncached before saying "invalid link".
  if (!read.data.bookings.some((r) => r.id === id)) {
    read = await deps.repo.readForWrite().catch(() => fail("service_unavailable" as const));
    if (!read.ok) return { status: "error" };
  }
  const booking = read.data.bookings.find((r) => r.id === id);
  if (!booking) return { status: "invalid" };
  const now = (deps.now ?? (() => new Date()))();
  const photo = noticeTable(booking, read.data.tables).photo;
  const status = booking.status === "cancelada" ? "cancelled" : isOver(booking, now) ? "past" : "active";
  return { status, booking, photo };
}
