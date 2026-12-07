// Servicio de reservas (AD-3, AD-5, AD-6, AD-15). Las escrituras de la web en Reservas: createBooking,
// cancelBooking y la marca de `aviso_error`. Todas bajo el candado `lock:<entorno>:reservas` (lock.ts),
// con lectura sin caché, presupuesto de 8 s y avisos después de soltar el candado. Las del panel, en panel.ts.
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

/** Lo que el servidor sabe de una reserva creada; la acción arma el ticket sin el número de mesa. */
export type CreatedBooking = {
  booking: Booking;
  shared: boolean;
  /** Clave de la foto de la mesa compartida. */
  photo?: string;
  cancelLink: string;
};

export type BookingFailure = { ok: false; error: BookingErrorCode; availability?: AvailabilityByPartySize; photo?: string };

/** Un reintento con la misma clave es el mismo pedido: mismo día, hora, personas y mail, y sigue confirmada. */
const isSameRequest = (r: Booking, e: BookingInput) =>
  r.status === "confirmada" && r.date === e.date && r.time === e.time && r.partySize === e.partySize && r.email.trim().toLowerCase() === e.email.trim().toLowerCase();

function availabilityFor(read: FullRead, config: Config, now: Date): AvailabilityByPartySize {
  const snapshot: Snapshot = { tables: read.tables, bookings: read.bookings, closures: read.closures };
  return availabilityByPartySize({ schedules: read.schedules, config, now, snapshot });
}

/**
 * createBooking(input) (AD-15). Dentro del candado: lectura sin caché, deduplicación por `clave`, ventana,
 * bloqueos, assignTable y escritura, en 8 s como máximo. El mail sale después de soltar el candado.
 */
export async function createBooking(input: BookingInput, deps: BookingDeps): Promise<{ ok: true; data: CreatedBooking } | BookingFailure> {
  const now = (deps.now ?? (() => new Date()))();
  type Internal = { ok: true; data: CreatedBooking; isNew: boolean; config: Config; tables: Table[] } | BookingFailure;

  let result: Awaited<ReturnType<typeof withLock<Internal>>>;
  try {
    result = await withLock<Internal>(deps, async (start) => {
      const read = await deps.repo.readForWrite();
      if (!read.ok) return { ok: false, error: "servicio_no_disponible" };
      const l = read.data;
      const config = buildConfig(l.config);
      const created = (booking: Booking, photo?: string): CreatedBooking => ({
        booking,
        shared: booking.shared,
        photo,
        cancelLink: cancelLink(booking, { secret: deps.secret, base: deps.base }),
      });

      // Reintento con la misma clave: si es el mismo pedido, la reserva ya está y se devuelve el mismo ticket
      // (sin otro mail). Si los datos no coinciden, no se devuelve nada de esa reserva.
      const previous = l.bookings.find((r) => r.id === input.requestId);
      if (previous) {
        if (!isSameRequest(previous, input)) return { ok: false, error: "datos_invalidos" };
        return { ok: true, data: created(previous, noticeTable(previous, l.tables).photo), isNew: false, config, tables: l.tables };
      }

      if (input.partySize > config.max_personas_reserva) return { ok: false, error: "grupo_grande" };
      const { from, to } = bookingWindow(now, config);
      const outsideWindow =
        input.date < from ||
        input.date > to ||
        !arrivalTimes(l.schedules, weekday(input.date)).includes(input.time) ||
        isPast(input.date, input.time, now, config) ||
        isClosed(l.closures, input.date, input.time);
      if (outsideWindow) return { ok: false, error: "fuera_de_ventana", availability: availabilityFor(l, config, now) };

      const assigned = assignTable(input.partySize, input.date, input.time, "web", l);
      if (!assigned.ok) {
        if (assigned.error === "grupo_grande") return { ok: false, error: "grupo_grande" };
        return { ok: false, error: "sin_cupo", availability: availabilityFor(l, config, now) };
      }
      const table = assigned.data;
      if (table.shared && !input.acceptShared) return { ok: false, error: "solo_compartida", photo: table.photo, availability: availabilityFor(l, config, now) };

      // Si la lectura tardó demasiado, el candado podría vencer durante la escritura: se aborta antes (AD-3).
      if (!hasTimeToWrite(deps, start)) {
        log({ event: "reserva_presupuesto_agotado", bookingId: input.requestId });
        return { ok: false, error: "servicio_no_disponible" };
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
        // La escritura pudo llegar a la planilla aunque la respuesta no (timeout): se relee antes de rendirse.
        const reread = await deps.repo.readForWrite().catch(() => fail("servicio_no_disponible" as const));
        const saved = reread.ok ? reread.data.bookings.find((r) => r.id === input.requestId) : undefined;
        if (!saved) return { ok: false, error: "servicio_no_disponible" };
        log({ event: "reserva_escrita_sin_respuesta", bookingId: input.requestId });
        return { ok: true, data: created(saved, table.shared ? table.photo : undefined), isNew: true, config, tables: l.tables };
      }
      return { ok: true, data: created(booking, table.shared ? table.photo : undefined), isNew: true, config, tables: l.tables };
    });
  } catch (error) {
    log({ event: "reserva_fallida", bookingId: input.requestId, error });
    return { ok: false, error: "servicio_no_disponible" };
  }

  if (!result.acquired) {
    log({ event: "reserva_candado_ocupado", bookingId: input.requestId });
    return { ok: false, error: "ocupado_reintentar" };
  }
  const r = result.value;
  if (!r.ok) {
    if (r.error !== "sin_cupo" && r.error !== "solo_compartida") log({ event: "reserva_rechazada", bookingId: input.requestId, error: r.error });
    return r;
  }
  log({ event: r.isNew ? "reserva_creada" : "reserva_repetida", bookingId: r.data.booking.id });
  if (r.isNew) await notifyAndRecord(deps, "confirmacion", r.data.booking, noticeTable(r.data.booking, r.tables), r.config);
  return { ok: true, data: r.data };
}

export type CancelError = "link_invalido" | "ya_cancelada" | "pasada" | "ocupado_reintentar" | "servicio_no_disponible";

/** La reserva ya pasó: `no_vino`, o su hora es anterior a ahora. */
export const isOver = (r: Booking, now: Date) => r.status === "no_vino" || isPast(r.date, r.time, now, { minutos_anticipacion_min: 0 });

/**
 * cancelBooking (AD-5): `confirmada → cancelada` por el cliente, con el POST de la página de la reserva.
 * Libera la mesa (una cancelada no ocupa) y manda el mail de cancelación después de soltar el candado.
 */
export async function cancelBooking(id: string, signature: string, deps: BookingDeps): Promise<Result<Booking, CancelError>> {
  if (!isValidSignature(id, signature, deps.secret)) return fail("link_invalido");
  const now = (deps.now ?? (() => new Date()))();
  type Internal = { ok: true; data: Booking; config: Config; tables: Table[] } | { ok: false; error: CancelError };
  let result: Awaited<ReturnType<typeof withLock<Internal>>>;
  try {
    result = await withLock<Internal>(deps, async (start) => {
      const read = await deps.repo.readForWrite();
      if (!read.ok) return fail("servicio_no_disponible");
      const booking = read.data.bookings.find((r) => r.id === id);
      if (!booking) return fail("link_invalido");
      if (booking.status === "cancelada") return fail("ya_cancelada");
      if (isOver(booking, now)) return fail("pasada");
      if (!hasTimeToWrite(deps, start, UPDATE_MS)) return fail("servicio_no_disponible");
      const changes = { status: "cancelada" as const, updatedAt: now.toISOString() };
      const written = await deps.repo.updateBooking(id, changes);
      if (!written.ok) return fail("servicio_no_disponible");
      return { ok: true, data: { ...booking, ...changes }, config: buildConfig(read.data.config), tables: read.data.tables };
    });
  } catch (error) {
    log({ event: "cancelacion_fallida", bookingId: id, error });
    return fail("servicio_no_disponible");
  }
  if (!result.acquired) return fail("ocupado_reintentar");
  const r = result.value;
  if (!r.ok) return r;
  log({ event: "reserva_cancelada", bookingId: id });
  await notifyAndRecord(deps, "cancelacion", r.data, noticeTable(r.data, r.tables), r.config);
  return ok(r.data);
}

export type BookingView =
  | { status: "invalido" }
  | { status: "error" }
  | { status: "vigente" | "cancelada" | "pasada"; booking: Booking; photo?: string };

/** La página de la reserva (GET): solo muestra, nunca cambia nada. */
export async function viewBooking(id: string, signature: string, deps: Pick<BookingDeps, "repo" | "secret" | "now">): Promise<BookingView> {
  if (!isValidSignature(id, signature, deps.secret)) return { status: "invalido" };
  let read: Result<Snapshot, "servicio_no_disponible"> = await deps.repo.readSnapshot().catch(() => fail("servicio_no_disponible" as const));
  if (!read.ok) return { status: "error" };
  // La firma es válida pero la lectura cacheada puede ser anterior a la reserva (link abierto enseguida):
  // antes de decir "link inválido" se lee sin caché.
  if (!read.data.bookings.some((r) => r.id === id)) {
    read = await deps.repo.readForWrite().catch(() => fail("servicio_no_disponible" as const));
    if (!read.ok) return { status: "error" };
  }
  const booking = read.data.bookings.find((r) => r.id === id);
  if (!booking) return { status: "invalido" };
  const now = (deps.now ?? (() => new Date()))();
  const photo = noticeTable(booking, read.data.tables).photo;
  const status = booking.status === "cancelada" ? "cancelada" : isOver(booking, now) ? "pasada" : "vigente";
  return { status, booking, photo };
}
