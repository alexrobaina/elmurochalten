// Cupo por inventario de mesas (AD-4) y ventana del widget (AD-15). Funciones puras, sin E/S: las usan la
// página (vía servidor), createBooking y, más adelante, el panel. No hay otra implementación.
import { weekday, instant, dateRange } from "@/lib/dates";
import { fail, ok, type Result } from "@/lib/result";
import {
  isPast,
  dayStatus,
  arrivalTimes,
  bookingWindow,
  type BookingConfig,
  type AvailabilityDay,
  type Schedule,
  type AvailabilitySlot,
  type PartyAvailability,
  type AvailabilityByPartySize,
} from "./contract";
import type { Closure, Channel, Table, Booking, Snapshot } from "./types";

/** Ids de mesa de una reserva ("5,7" → ["5", "7"]). */
export const tableIdsOf = (r: Pick<Booking, "tableId">): string[] =>
  r.tableId
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

/**
 * Una reserva `confirmada` de esa fecha ocupa sus mesas en `h` salvo que tenga `liberada_en` anterior (o igual)
 * al instante de `h`. Sin `liberada_en` ocupa toda la fecha, también los horarios anteriores a su hora.
 * `cancelada` y `no_vino` nunca ocupan.
 */
export function occupies(booking: Booking, date: string, h: string): boolean {
  if (booking.status !== "confirmada" || booking.date !== date) return false;
  if (!booking.releasedAt) return true;
  const released = Date.parse(booking.releasedAt);
  if (Number.isNaN(released)) return true;
  return released > instant(date, h).getTime();
}

/** Mesa propia: `max_personas` si nadie la ocupa en `h`, si no 0. Compartida: lo que queda. */
export function freeSeats(table: Table, date: string, h: string, bookings: Booking[]): number {
  const atTable = bookings.filter((r) => tableIdsOf(r).includes(table.id) && occupies(r, date, h));
  if (!table.shared) return atTable.length ? 0 : table.maxPartySize;
  return Math.max(0, table.maxPartySize - atTable.reduce((s, r) => s + r.partySize, 0));
}

/**
 * Hasta qué hora una mesa queda libre para quien llega sin reservar (tablero del panel): la hora de la primera
 * reserva confirmada sin liberar de esa fecha. null: libre toda la noche.
 */
export function freeUntil(table: Table, date: string, bookings: Booking[]): string | null {
  const times = bookings
    .filter((r) => r.status === "confirmada" && r.date === date && !r.releasedAt && tableIdsOf(r).includes(table.id))
    .map((r) => r.time)
    .sort();
  return times[0] ?? null;
}

/** Un bloqueo `activo` cubre `h` si desde ≤ fecha ≤ hasta y, con horas, hora_desde ≤ h < hora_hasta (AD-19). */
export function closureCovers(b: Closure, date: string, h?: string): boolean {
  if (b.status !== "activo" || date < b.from || date > b.to) return false;
  if (!b.fromTime && !b.toTime) return true;
  if (h === undefined) return false;
  return (!b.fromTime || b.fromTime <= h) && (!b.toTime || h < b.toTime);
}

export const isClosed = (closures: Closure[], date: string, h: string) => closures.some((b) => closureCovers(b, date, h));

const fits = (m: Table, p: number, channel: Channel) => m.active && (channel !== "web" || m.web) && m.minPartySize <= p && p <= m.maxPartySize;

/** ¿Alguna mesa activa (web, si el canal es web) admite `p` personas? Si no, es `large_group`. */
export const anyTableFits = (p: number, channel: Channel, tables: Table[]) => tables.some((m) => fits(m, p, channel));

export type AssignmentError = "no_availability" | "large_group";

/**
 * Mesa para `p` personas en (fecha, h). Primero las propias, por `max − min`, `max` y `orden`, todo ascendente;
 * si no hay, la compartida con menos lugares libres que alcance, y a igualdad por `orden`.
 * Ningún bloqueo activo puede cubrir la fecha y hora.
 */
export function assignTable(p: number, date: string, h: string, channel: Channel, snapshot: Snapshot): Result<Table, AssignmentError> {
  const { tables, bookings, closures } = snapshot;
  if (!anyTableFits(p, channel, tables)) return fail("large_group");
  if (isClosed(closures, date, h)) return fail("no_availability");
  const candidates = tables.filter((m) => fits(m, p, channel)).map((m) => ({ m, free: freeSeats(m, date, h, bookings) }));
  const own = candidates
    .filter(({ m, free }) => !m.shared && free >= p)
    .sort(
      (a, b) =>
        a.m.maxPartySize - a.m.minPartySize - (b.m.maxPartySize - b.m.minPartySize) || a.m.maxPartySize - b.m.maxPartySize || a.m.order - b.m.order,
    );
  if (own.length) return ok(own[0].m);
  const shared = candidates.filter(({ m, free }) => m.shared && free >= p).sort((a, b) => a.free - b.free || a.m.order - b.m.order);
  if (shared.length) return ok(shared[0].m);
  return fail("no_availability");
}

export type AvailabilityContext = { schedules: Schedule[]; config: BookingConfig; now: Date; snapshot: Snapshot };

/**
 * queryAvailability(personas): por cada día de la ventana, su estado y el de cada horario. Corre solo en el
 * servidor. Como una reserva ocupa su mesa toda la fecha, las horas de un día solo difieren por bloqueos por
 * hora, la anticipación o Horarios. `foto` es la clave de la foto de la mesa compartida que se asignaría.
 */
export function queryAvailability(partySize: number, { schedules, config, now, snapshot }: AvailabilityContext): PartyAvailability {
  const largeGroup = !anyTableFits(partySize, "web", snapshot.tables);
  const { from, to } = bookingWindow(now, config);
  const days: AvailabilityDay[] = [];
  for (const date of dateRange(from, to)) {
    let photo: string | undefined;
    const times = arrivalTimes(schedules, weekday(date)).map((time): AvailabilitySlot => {
      if (isClosed(snapshot.closures, date, time)) return { time, status: "blocked", shared: false };
      if (isPast(date, time, now, config)) return { time, status: "past", shared: false };
      const m = assignTable(partySize, date, time, "web", snapshot);
      if (!m.ok) return { time, status: "full", shared: false };
      if (!m.data.shared) return { time, status: "free", shared: false };
      photo ??= m.data.photo;
      return { time, status: "shared", shared: true };
    });
    const status = dayStatus(times);
    if (status === null) continue;
    days.push(photo ? { date, status, times, photo } : { date, status, times });
  }
  return { largeGroup, days };
}

/**
 * La ventana de 1 a `max_personas_reserva` personas que la página manda al widget, sin pasar de la mesa web
 * activa más grande: para más personas ninguna mesa admite y el widget ya ofrece WhatsApp (large_group).
 */
export function availabilityByPartySize(ctx: AvailabilityContext): AvailabilityByPartySize {
  const largest = Math.max(0, ...ctx.snapshot.tables.filter((m) => m.active && m.web).map((m) => m.maxPartySize));
  const cap = Math.min(ctx.config.max_personas_reserva, largest);
  const output: AvailabilityByPartySize = {};
  for (let p = 1; p <= cap; p++) output[p] = queryAvailability(p, ctx);
  return output;
}
