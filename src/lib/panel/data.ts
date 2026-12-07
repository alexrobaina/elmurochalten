// Datos del panel: las lecturas cacheadas de AD-10 (Mesas 600 s, Reservas y Bloqueos 60 s) con las filas con
// problemas, Horarios y Config. Lo que decide es la lectura sin caché bajo el candado (features/bookings/panel.ts).
import { getConfig } from "@/features/config/service";
import { DEFAULT_CONFIG, type Config } from "@/features/config/types";
import type { Schedule } from "@/features/bookings/contract";
import type { SnapshotPanel } from "@/features/bookings/port";
import type { BookingDeps } from "@/features/bookings/service";
import { chaltenDate, instant } from "@/lib/dates";
import { getRepos, getBookingDeps } from "@/lib/container";
import { env, isLocalDevMachine } from "@/lib/env";
import { log } from "@/lib/log";

export type PanelData = { snapshot: SnapshotPanel; schedules: Schedule[]; config: Config; now: Date };

/**
 * Reloj del panel. En desarrollo, PANEL_AHORA ("18:20" de hoy o un ISO) fija desde dónde corre, para probar la
 * tolerancia; avanza con el reloj real. En cualquier host se ignora.
 */
export function panelNow(): Date {
  const e = env();
  const real = new Date();
  if (!e.PANEL_AHORA || !isLocalDevMachine(e)) return real;
  const g = globalThis as typeof globalThis & { __elMuroClockOffset?: number };
  if (g.__elMuroClockOffset === undefined) {
    const v = e.PANEL_AHORA.trim();
    const destination = /^\d{2}:\d{2}$/.test(v) ? instant(chaltenDate(real), v) : new Date(v);
    g.__elMuroClockOffset = Number.isNaN(destination.getTime()) ? 0 : destination.getTime() - real.getTime();
  }
  return new Date(real.getTime() + g.__elMuroClockOffset);
}

export async function loadPanel(): Promise<{ ok: true; data: PanelData } | { ok: false }> {
  try {
    const repos = await getRepos();
    const [snapshot, schedules, { config, available }] = await Promise.all([repos.bookings.readSnapshot(), repos.schedules.readSchedules(), getConfig(repos.config)]);
    if (!snapshot.ok || !schedules.ok || !available) return { ok: false };
    return { ok: true, data: { snapshot: snapshot.data, schedules: schedules.data, config, now: panelNow() } };
  } catch (error) {
    log({ event: "panel_lectura_fallida", error });
    return { ok: false };
  }
}

export const defaultConfig = (): Config => ({ ...DEFAULT_CONFIG });

/** Dependencias de las escrituras del panel: las del servicio de reservas, con el reloj del panel. */
export async function depsPanel(): Promise<BookingDeps | null> {
  try {
    const deps = await getBookingDeps();
    return deps ? { ...deps, now: panelNow } : null;
  } catch (error) {
    log({ event: "panel_sin_servicios", error });
    return null;
  }
}
