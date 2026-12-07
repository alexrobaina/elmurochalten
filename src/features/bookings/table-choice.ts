// Elección de mesa del panel (AD-4, AD-20) y sus códigos de error. Sin E/S ni nada de servidor: la usan las
// escrituras del panel bajo el candado (panel.ts) y, en el navegador, Nueva y Editar para proponer la mesa con
// los datos de la página. Lo que decide es la lectura bajo el candado. Toda la lógica de cupo es la de tables.ts.
import { chaltenDate, addDays } from "@/lib/dates";
import { assignTable, isClosed, freeSeats } from "./tables";
import type { Table, Snapshot } from "./types";

/** Códigos de error del panel. La interfaz los traduce (y suma `sesion_vencida`, que decide la acción). */
export const PANEL_ERROR_CODES = [
  "sin_cupo",
  "grupo_grande",
  "mesa_ocupada",
  "dia_cerrado",
  "datos_invalidos",
  "no_encontrada",
  "transicion_invalida",
  "fuera_de_servicio",
  "sin_llegada",
  "ocupado_reintentar",
  "servicio_no_disponible",
] as const;
export type PanelErrorCode = (typeof PANEL_ERROR_CODES)[number];

/** Lo que la interfaz necesita para escribir el error ("La mesa 8 está ocupada a las 19…"). */
export type PanelErrorDetail = { table?: string; partySize?: number; time?: string; fields?: string[]; reason?: "ocupada" | "capacidad" | "varias" };
export type PanelFailure = { ok: false; error: PanelErrorCode; detail?: PanelErrorDetail };
export type PanelResult<T> = { ok: true; data: T } | PanelFailure;

export const error = (code: PanelErrorCode, detail?: PanelErrorDetail): PanelFailure => (detail ? { ok: false, error: code, detail } : { ok: false, error: code });

/** Elección de mesa del equipo: una o varias mesas, y forzar (AD-4: queda `forzada`). */
export type TableChoice = { tableIds?: string[]; force?: boolean };

/**
 * La mesa de una reserva del panel para `p` personas en (fecha, hora), sobre un snapshot sin esa reserva (la que
 * se edita no se cuenta a sí misma). Un bloqueo activo no se fuerza (`dia_cerrado`). Con mesas elegidas, se
 * validan con `freeSeats` y el rango de la mesa; forzar salta eso y deja `forzada`. Sin elección, se intenta
 * primero la mesa actual (`actual`) y después `assignTable` con canal panel.
 */
export function resolveTable(
  p: number,
  date: string,
  time: string,
  choice: TableChoice,
  snap: Snapshot,
  current: string[] = [],
): PanelResult<{ tableId: string; shared: boolean; forced: boolean }> {
  if (isClosed(snap.closures, date, time)) return error("dia_cerrado");
  const ids = [...new Set((choice.tableIds ?? []).map((s) => s.trim()).filter(Boolean))];
  if (ids.length) {
    const tables = ids.map((id) => snap.tables.find((m) => m.id === id && m.active));
    if (tables.some((m) => !m)) return error("datos_invalidos", { fields: ["table"] });
    const chosen = tables as Table[];
    const m = chosen[0];
    const free = freeSeats(m, date, time, snap.bookings);
    // Mesa vacía que no alcanza: capacidad. Con gente: ocupada. Varias mesas juntas: siempre forzado.
    const reason =
      chosen.length > 1 ? ("varias" as const) : free < p ? (free < m.maxPartySize ? ("ocupada" as const) : ("capacidad" as const)) : p < m.minPartySize ? ("capacidad" as const) : null;
    if (reason && !choice.force) return error("mesa_ocupada", { table: ids.join(","), time, partySize: p, reason });
    return { ok: true, data: { tableId: ids.join(","), shared: chosen.some((x) => x.shared), forced: reason !== null } };
  }
  if (current.length === 1) {
    const m = snap.tables.find((x) => x.id === current[0] && x.active);
    if (m && m.minPartySize <= p && p <= m.maxPartySize && freeSeats(m, date, time, snap.bookings) >= p) {
      return { ok: true, data: { tableId: m.id, shared: m.shared, forced: false } };
    }
  }
  // Mesas juntas ("7,8", forzada): se conservan si siguen activas y ninguna la ocupa otra reserva a esa hora.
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


/** Llegaron, Mesa liberada y No vino: solo en reservas de hoy o de ayer (el servicio que pasó de medianoche). */
export const isInService = (date: string, now: Date) => {
  const today = chaltenDate(now);
  return date === today || date === addDays(today, -1);
};

