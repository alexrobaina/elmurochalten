// Panel table choice (AD-4, AD-20) and its error codes. No I/O or server code: used by the panel's
// writes under the lock (panel.ts) and, in the browser, by New and Edit to suggest a table from
// the page data. The read under the lock is what decides. All availability logic lives in tables.ts.
import { chaltenDate, addDays } from "@/lib/dates";
import { assignTable, isClosed, freeSeats } from "./tables";
import type { Table, Snapshot } from "./types";

/** Panel error codes. The UI translates them (and adds `session_expired`, which the action decides). */
export const PANEL_ERROR_CODES = [
  "no_availability",
  "large_group",
  "table_taken",
  "day_closed",
  "invalid_data",
  "not_found",
  "invalid_transition",
  "outside_service",
  "no_arrival",
  "busy_retry",
  "service_unavailable",
] as const;
export type PanelErrorCode = (typeof PANEL_ERROR_CODES)[number];

/** What the UI needs to word the error ("La mesa 8 está ocupada a las 19…"). */
export type PanelErrorDetail = { table?: string; partySize?: number; time?: string; fields?: string[]; reason?: "taken" | "capacity" | "several" };
export type PanelFailure = { ok: false; error: PanelErrorCode; detail?: PanelErrorDetail };
export type PanelResult<T> = { ok: true; data: T } | PanelFailure;

export const error = (code: PanelErrorCode, detail?: PanelErrorDetail): PanelFailure => (detail ? { ok: false, error: code, detail } : { ok: false, error: code });

/** The team's table choice: one or more tables, and force (AD-4: marked `forzada`). */
export type TableChoice = { tableIds?: string[]; force?: boolean };

/**
 * The table for a panel booking of `p` guests at (date, time), over a snapshot without that booking (the one
 * being edited does not count itself). An active closure cannot be forced (`day_closed`). With chosen tables, they
 * are checked with `freeSeats` and the table's range; forcing skips that and marks it forced. With no choice, it tries
 * the current table (`current`) first and then `assignTable` with the panel channel.
 */
export function resolveTable(
  p: number,
  date: string,
  time: string,
  choice: TableChoice,
  snap: Snapshot,
  current: string[] = [],
): PanelResult<{ tableId: string; shared: boolean; forced: boolean }> {
  if (isClosed(snap.closures, date, time)) return error("day_closed");
  const ids = [...new Set((choice.tableIds ?? []).map((s) => s.trim()).filter(Boolean))];
  if (ids.length) {
    const tables = ids.map((id) => snap.tables.find((m) => m.id === id && m.active));
    if (tables.some((m) => !m)) return error("invalid_data", { fields: ["table"] });
    const chosen = tables as Table[];
    const m = chosen[0];
    const free = freeSeats(m, date, time, snap.bookings);
    // Empty table that is too small: capacity. With people: taken. Several tables joined: always forced.
    const reason =
      chosen.length > 1 ? ("several" as const) : free < p ? (free < m.maxPartySize ? ("taken" as const) : ("capacity" as const)) : p < m.minPartySize ? ("capacity" as const) : null;
    if (reason && !choice.force) return error("table_taken", { table: ids.join(","), time, partySize: p, reason });
    return { ok: true, data: { tableId: ids.join(","), shared: chosen.some((x) => x.shared), forced: reason !== null } };
  }
  if (current.length === 1) {
    const m = snap.tables.find((x) => x.id === current[0] && x.active);
    if (m && m.minPartySize <= p && p <= m.maxPartySize && freeSeats(m, date, time, snap.bookings) >= p) {
      return { ok: true, data: { tableId: m.id, shared: m.shared, forced: false } };
    }
  }
  // Joined tables ("7,8", forced): kept if still active and none is taken by another booking at that time.
  if (current.length > 1) {
    const joined = current.map((id) => snap.tables.find((x) => x.id === id && x.active));
    const free = joined.every((m) => m && freeSeats(m, date, time, snap.bookings) === m.maxPartySize);
    if (free) return { ok: true, data: { tableId: current.join(","), shared: joined.some((m) => m?.shared), forced: true } };
  }
  if (current.length && choice.force) {
    const shared = current.some((id) => snap.tables.find((m) => m.id === id)?.shared);
    return { ok: true, data: { tableId: current.join(","), shared, forced: true } };
  }
  const assigned = assignTable(p, date, time, "panel", snap);
  if (!assigned.ok) return error(assigned.error, { partySize: p, time, ...(current.length ? { table: current.join(",") } : {}) });
  return { ok: true, data: { tableId: assigned.data.id, shared: assigned.data.shared, forced: false } };
}


/** Arrived, Released and No-show: only on today's or yesterday's bookings (a service that ran past midnight). */
export const isInService = (date: string, now: Date) => {
  const today = chaltenDate(now);
  return date === today || date === addDays(today, -1);
};

