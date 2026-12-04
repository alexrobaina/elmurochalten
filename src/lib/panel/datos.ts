// Datos del panel: las lecturas cacheadas de AD-10 (Mesas 600 s, Reservas y Bloqueos 60 s) con las filas con
// problemas, Horarios y Config. Lo que decide es la lectura sin caché bajo el candado (features/reservas/panel.ts).
import { getConfig } from "@/features/config/servicio";
import { CONFIG_POR_DEFECTO, type Config } from "@/features/config/tipos";
import type { Horario } from "@/features/reservas/contrato";
import type { SnapshotPanel } from "@/features/reservas/puerto";
import type { DepsReservas } from "@/features/reservas/servicio";
import { fechaEnChalten, instante } from "@/lib/fechas";
import { getRepos, getServiciosReserva } from "@/lib/container";
import { env, esLocalSinHost } from "@/lib/env";
import { log } from "@/lib/log";

export type DatosPanel = { snapshot: SnapshotPanel; horarios: Horario[]; config: Config; ahora: Date };

/**
 * Reloj del panel. En desarrollo, PANEL_AHORA ("18:20" de hoy o un ISO) fija desde dónde corre, para probar la
 * tolerancia; avanza con el reloj real. En cualquier host se ignora.
 */
export function ahoraPanel(): Date {
  const e = env();
  const real = new Date();
  if (!e.PANEL_AHORA || !esLocalSinHost(e)) return real;
  const g = globalThis as typeof globalThis & { __elMuroDesfase?: number };
  if (g.__elMuroDesfase === undefined) {
    const v = e.PANEL_AHORA.trim();
    const destino = /^\d{2}:\d{2}$/.test(v) ? instante(fechaEnChalten(real), v) : new Date(v);
    g.__elMuroDesfase = Number.isNaN(destino.getTime()) ? 0 : destino.getTime() - real.getTime();
  }
  return new Date(real.getTime() + g.__elMuroDesfase);
}

export async function cargarPanel(): Promise<{ ok: true; datos: DatosPanel } | { ok: false }> {
  try {
    const repos = await getRepos();
    const [snapshot, horarios, { config, disponible }] = await Promise.all([repos.reservas.leerSnapshot(), repos.horarios.leerHorarios(), getConfig(repos.config)]);
    if (!snapshot.ok || !horarios.ok || !disponible) return { ok: false };
    return { ok: true, datos: { snapshot: snapshot.data, horarios: horarios.data, config, ahora: ahoraPanel() } };
  } catch (error) {
    log({ evento: "panel_lectura_fallida", error });
    return { ok: false };
  }
}

export const configPorDefecto = (): Config => ({ ...CONFIG_POR_DEFECTO });

/** Dependencias de las escrituras del panel: las del servicio de reservas, con el reloj del panel. */
export async function depsPanel(): Promise<DepsReservas | null> {
  try {
    const deps = await getServiciosReserva();
    return deps ? { ...deps, ahora: ahoraPanel } : null;
  } catch (error) {
    log({ evento: "panel_sin_servicios", error });
    return null;
  }
}
