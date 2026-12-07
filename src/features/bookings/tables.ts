// Availability from the table inventory (AD-4) and the widget window (AD-15). Pure functions, no I/O: used by the
// page (via the server), createBooking and, later on, the panel. There is no other implementation.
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

/** Table ids of a booking ("5,7" → ["5", "7"]). */
export const tableIdsOf = (r: Pick<Booking, "tableId">): string[] =>
  r.tableId
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

/**
 * A `confirmada` booking on that date occupies its tables at `h` unless its `releasedAt` is before (or equal to)
 * the instant of `h`. Without `releasedAt` it occupies the whole date, including times before its own.
 * `cancelada` and `no_vino` never occupy.
 */
export function occupies(booking: Booking, date: string, h: string): boolean {
  if (booking.status !== "confirmada" || booking.date !== date) return false;
  if (!booking.releasedAt) return true;
  const released = Date.parse(booking.releasedAt);
  if (Number.isNaN(released)) return true;
  return released > instant(date, h).getTime();
}

/** Own table: `maxPartySize` if nobody occupies it at `h`, otherwise 0. Shared: whatever is left. */
export function freeSeats(table: Table, date: string, h: string, bookings: Booking[]): number {
  const atTable = bookings.filter((r) => tableIdsOf(r).includes(table.id) && occupies(r, date, h));
  if (!table.shared) return atTable.length ? 0 : table.maxPartySize;
  return Math.max(0, table.maxPartySize - atTable.reduce((s, r) => s + r.partySize, 0));
}

/**
 * Until what time a table is free for walk-ins (panel board): the time of the first unreleased
 * confirmed booking on that date. null: free all night.
 */
export function freeUntil(table: Table, date: string, bookings: Booking[]): string | null {
  const times = bookings
    .filter((r) => r.status === "confirmada" && r.date === date && !r.releasedAt && tableIdsOf(r).includes(table.id))
    .map((r) => r.time)
    .sort();
  return times[0] ?? null;
}

/** An `activo` closure covers `h` if from ≤ date ≤ to and, with times, fromTime ≤ h < toTime (AD-19). */
export function closureCovers(b: Closure, date: string, h?: string): boolean {
  if (b.status !== "activo" || date < b.from || date > b.to) return false;
  if (!b.fromTime && !b.toTime) return true;
  if (h === undefined) return false;
  return (!b.fromTime || b.fromTime <= h) && (!b.toTime || h < b.toTime);
}

export const isClosed = (closures: Closure[], date: string, h: string) => closures.some((b) => closureCovers(b, date, h));

const fits = (m: Table, p: number, channel: Channel) => m.active && (channel !== "web" || m.web) && m.minPartySize <= p && p <= m.maxPartySize;

/** Does any active table (web, if the channel is web) fit `p` guests? If not, it is `large_group`. */
export const anyTableFits = (p: number, channel: Channel, tables: Table[]) => tables.some((m) => fits(m, p, channel));

export type AssignmentError = "no_availability" | "large_group";

/**
 * Table for `p` guests at (date, h). Own tables first, by `max − min`, `max` and `order`, all ascending;
 * if none, the shared table with the fewest free seats that still fits, ties broken by `order`.
 * No active closure may cover the date and time.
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
 * queryAvailability(partySize): for each day in the window, its status and that of each time. Runs only on the
 * server. Since a booking occupies its table for the whole date, a day's times only differ by time-range
 * closures, the lead time or Horarios. `photo` is the photo key of the shared table that would be assigned.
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
 * Availability for 1 to `max_personas_reserva` guests that the page sends to the widget, capped at the largest
 * active web table: no table fits larger parties and the widget already offers WhatsApp (large_group).
 */
export function availabilityByPartySize(ctx: AvailabilityContext): AvailabilityByPartySize {
  const largest = Math.max(0, ...ctx.snapshot.tables.filter((m) => m.active && m.web).map((m) => m.maxPartySize));
  const cap = Math.min(ctx.config.max_personas_reserva, largest);
  const output: AvailabilityByPartySize = {};
  for (let p = 1; p <= cap; p++) output[p] = queryAvailability(p, ctx);
  return output;
}
