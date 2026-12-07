// Panel data: the AD-10 cached reads (Mesas 600 s, Reservas and Bloqueos 60 s) with the problem rows,
// Horarios and Config. What decides is the uncached read under the lock (features/bookings/panel.ts).
import { getConfig } from "@/features/config/service";
import { DEFAULT_CONFIG, type Config } from "@/features/config/types";
import type { Schedule } from "@/features/bookings/contract";
import type { PanelSnapshot } from "@/features/bookings/port";
import type { BookingDeps } from "@/features/bookings/service";
import { chaltenDate, instant } from "@/lib/dates";
import { getRepos, getBookingDeps } from "@/lib/container";
import { env, isLocalDevMachine } from "@/lib/env";
import { log } from "@/lib/log";

export type PanelData = { snapshot: PanelSnapshot; schedules: Schedule[]; config: Config; now: Date };

/**
 * Panel clock. In development, PANEL_AHORA ("18:20" today or an ISO timestamp) sets where it starts, to test the
 * grace period; it advances with the real clock. Ignored on any host.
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
    log({ event: "panel_read_failed", error });
    return { ok: false };
  }
}

export const defaultConfig = (): Config => ({ ...DEFAULT_CONFIG });

/** Dependencies of panel writes: the booking service's, with the panel clock. */
export async function panelDeps(): Promise<BookingDeps | null> {
  try {
    const deps = await getBookingDeps();
    return deps ? { ...deps, now: panelNow } : null;
  } catch (error) {
    log({ event: "panel_no_deps", error });
    return null;
  }
}
