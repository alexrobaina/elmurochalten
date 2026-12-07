// Elección de mesa del panel (AD-4, AD-20) y sus códigos de error. Sin E/S ni nada de servidor: la usan las
// escrituras del panel bajo el candado (panel.ts) y, en el navegador, Nueva y Editar para proponer la mesa con
// los datos de la página. Lo que decide es la lectura bajo el candado. Toda la lógica de cupo es la de tables.ts.
import { fechaEnChalten, sumarDias } from "@/lib/dates";
import { asignarMesa, bloqueada, lugaresLibres } from "./tables";
import type { Mesa, Snapshot } from "./types";

/** Códigos de error del panel. La interfaz los traduce (y suma `sesion_vencida`, que decide la acción). */
export const CODIGOS_PANEL = [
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
export type CodigoPanel = (typeof CODIGOS_PANEL)[number];

/** Lo que la interfaz necesita para escribir el error ("La mesa 8 está ocupada a las 19…"). */
export type DetallePanel = { mesa?: string; personas?: number; hora?: string; campos?: string[]; motivo?: "ocupada" | "capacidad" | "varias" };
export type FallaPanel = { ok: false; error: CodigoPanel; detalle?: DetallePanel };
export type ResultadoPanel<T> = { ok: true; data: T } | FallaPanel;

export const error = (codigo: CodigoPanel, detalle?: DetallePanel): FallaPanel => (detalle ? { ok: false, error: codigo, detalle } : { ok: false, error: codigo });

/** Elección de mesa del equipo: una o varias mesas, y forzar (AD-4: queda `forzada`). */
export type EleccionMesa = { mesaIds?: string[]; forzar?: boolean };

/**
 * La mesa de una reserva del panel para `p` personas en (fecha, hora), sobre un snapshot sin esa reserva (la que
 * se edita no se cuenta a sí misma). Un bloqueo activo no se fuerza (`dia_cerrado`). Con mesas elegidas, se
 * validan con `lugaresLibres` y el rango de la mesa; forzar salta eso y deja `forzada`. Sin elección, se intenta
 * primero la mesa actual (`actual`) y después `asignarMesa` con canal panel.
 */
export function resolverMesa(
  p: number,
  fecha: string,
  hora: string,
  eleccion: EleccionMesa,
  snap: Snapshot,
  actual: string[] = [],
): ResultadoPanel<{ mesaId: string; compartida: boolean; forzada: boolean }> {
  if (bloqueada(snap.bloqueos, fecha, hora)) return error("dia_cerrado");
  const ids = [...new Set((eleccion.mesaIds ?? []).map((s) => s.trim()).filter(Boolean))];
  if (ids.length) {
    const mesas = ids.map((id) => snap.mesas.find((m) => m.id === id && m.activo));
    if (mesas.some((m) => !m)) return error("datos_invalidos", { campos: ["mesa"] });
    const elegidas = mesas as Mesa[];
    const m = elegidas[0];
    const libres = lugaresLibres(m, fecha, hora, snap.reservas);
    // Mesa vacía que no alcanza: capacidad. Con gente: ocupada. Varias mesas juntas: siempre forzado.
    const motivo =
      elegidas.length > 1 ? ("varias" as const) : libres < p ? (libres < m.maxPersonas ? ("ocupada" as const) : ("capacidad" as const)) : p < m.minPersonas ? ("capacidad" as const) : null;
    if (motivo && !eleccion.forzar) return error("mesa_ocupada", { mesa: ids.join(","), hora, personas: p, motivo });
    return { ok: true, data: { mesaId: ids.join(","), compartida: elegidas.some((x) => x.compartida), forzada: motivo !== null } };
  }
  if (actual.length === 1) {
    const m = snap.mesas.find((x) => x.id === actual[0] && x.activo);
    if (m && m.minPersonas <= p && p <= m.maxPersonas && lugaresLibres(m, fecha, hora, snap.reservas) >= p) {
      return { ok: true, data: { mesaId: m.id, compartida: m.compartida, forzada: false } };
    }
  }
  // Mesas juntas ("7,8", forzada): se conservan si siguen activas y ninguna la ocupa otra reserva a esa hora.
  if (actual.length > 1) {
    const juntas = actual.map((id) => snap.mesas.find((x) => x.id === id && x.activo));
    const libres = juntas.every((m) => m && lugaresLibres(m, fecha, hora, snap.reservas) === m.maxPersonas);
    if (libres) return { ok: true, data: { mesaId: actual.join(","), compartida: juntas.some((m) => m?.compartida), forzada: true } };
  }
  if (actual.length && eleccion.forzar) {
    const compartida = actual.some((id) => snap.mesas.find((m) => m.id === id)?.compartida);
    return { ok: true, data: { mesaId: actual.join(","), compartida, forzada: true } };
  }
  const asignada = asignarMesa(p, fecha, hora, "panel", snap);
  if (!asignada.ok) return error(asignada.error, { personas: p, hora, ...(actual.length ? { mesa: actual.join(",") } : {}) });
  return { ok: true, data: { mesaId: asignada.data.id, compartida: asignada.data.compartida, forzada: false } };
}


/** Llegaron, Mesa liberada y No vino: solo en reservas de hoy o de ayer (el servicio que pasó de medianoche). */
export const esDeServicio = (fecha: string, ahora: Date) => {
  const hoy = fechaEnChalten(ahora);
  return fecha === hoy || fecha === sumarDias(hoy, -1);
};

