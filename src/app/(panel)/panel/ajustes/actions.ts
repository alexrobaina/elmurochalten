"use server";
// Ajustes screen server actions (AD-21, part 3b): Horarios, Mesas and Config. Each one validates its input with zod,
// checks the session, the panel allowlist and `carta_emails` (the same permission as Carta and Textos), writes through
// the settings editor (under the `reservas` lock: availability reads these tabs uncached inside it, AD-3) and, if it
// wrote, expires the tab's tag and refreshes: the widget offers the change on its next load, within seconds.
import { refresh } from "next/cache";
import { z } from "zod";
import type { Values } from "@/features/content/schema";
import {
  addSchedule,
  createTable,
  deleteSchedule,
  looseBase,
  moveTable,
  saveConfig,
  saveSchedule,
  saveTable,
  validNewSchedule,
  validScheduleActive,
  validTableValues,
  type SettingsEditError,
  type SettingsEditResult,
  type SettingsEditorDeps,
  type SettingsErrorDetail,
} from "@/features/settings/editor";
import type { ScheduleKey } from "@/features/settings/port";
import { SCHEDULE_ACTIVE_SCHEMA, TABLE_SCHEMA, configGroup } from "@/features/settings/schemas";
import { getRepos } from "@/lib/container";
import { expireTags } from "@/lib/panel/expire";
import { actionSession, canEditMenu } from "@/lib/panel/session";
import { settingsEditorDeps } from "@/lib/panel/settings";
import { TAGS } from "@/lib/tags";

export type SettingsActionError = SettingsEditError | "session_expired" | "no_access";
export type SettingsResponse<T> = { ok: true; data: T } | { ok: false; error: SettingsActionError; detail?: SettingsErrorDetail };

const INVALID = { ok: false as const, error: "invalid_data" as const };
const keySchema = z.object({ weekday: z.number().int().min(1).max(7), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/) });
/** An existing table's id: the parser's rule (any text up to 64), since the sheet may have any. New ones: TABLE_ID. */
const tableIdSchema = z.string().trim().min(1).max(64);

/** Session, panel allowlist and carta_emails, in that order; then the editor's dependencies. */
async function withSettings<T>(fn: (deps: SettingsEditorDeps) => Promise<SettingsResponse<T>>): Promise<SettingsResponse<T>> {
  const s = await actionSession();
  if (s.status === "no_session" || s.status === "no_access") return { ok: false, error: "session_expired" };
  if (s.status === "config_down") return { ok: false, error: "service_unavailable" };
  const access = await canEditMenu(s.email);
  // Config down: error band, never "no access" (AD-8).
  if (access === "config_down") return { ok: false, error: "service_unavailable" };
  if (access === "no") return { ok: false, error: "no_access" };
  const deps = await settingsEditorDeps();
  if (!deps) return { ok: false, error: "service_unavailable" };
  return fn(deps);
}

/** After a write: the widget, the site and this screen read again (AD-10). Nothing changed: nothing expires. */
function afterWrite<T>(tag: string, r: SettingsEditResult<T>): SettingsEditResult<T> {
  if (!r.ok) return r;
  const data = r.data as { changed?: string[]; moved?: boolean };
  if ((data.changed && !data.changed.length) || data.moved === false) return r;
  expireTags([tag]);
  try {
    refresh();
  } catch {}
  return r;
}

// ── Horarios ──────────────────────────────────────────────────────────────────────────────────────────

/** Turns an arrival time on or off. `base` is what the screen showed: a change made in the sheet meanwhile stays. */
export async function saveScheduleAction(key: ScheduleKey, values: Values, base: Values): Promise<SettingsResponse<{ changed: string[] }>> {
  const k = keySchema.safeParse(key);
  if (!k.success) return INVALID;
  const v = validScheduleActive(values);
  if (!v.ok) return v;
  const b = looseBase(SCHEDULE_ACTIVE_SCHEMA, base);
  if (!b.ok) return INVALID;
  return withSettings(async (deps) => afterWrite(TAGS.schedules, await saveSchedule(k.data, v.data, b.data, deps)));
}

/** A new arrival time (day, HH:mm, active). The same day and time twice: `invalid_data` on `hora`, `duplicate`. */
export async function addScheduleAction(values: Values): Promise<SettingsResponse<ScheduleKey>> {
  const v = validNewSchedule(values);
  if (!v.ok) return v;
  return withSettings(async (deps) => afterWrite(TAGS.schedules, await addSchedule(v.data, deps)));
}

/** Deletes an arrival time. Bookings already made for it are not touched. */
export async function deleteScheduleAction(key: ScheduleKey): Promise<SettingsResponse<ScheduleKey>> {
  const k = keySchema.safeParse(key);
  if (!k.success) return INVALID;
  return withSettings(async (deps) => afterWrite(TAGS.schedules, await deleteSchedule(k.data, deps)));
}

// ── Mesas ─────────────────────────────────────────────────────────────────────────────────────────────

/**
 * New (id null: the `id` goes in `values`, chosen once) or edit. An edit also sends `base`, what the form opened with:
 * only what the person changed is written. Mesas are never deleted: `activo` turns them off.
 */
export async function saveTableAction(id: string | null, values: Values, base?: Values): Promise<SettingsResponse<{ id: string; changed?: string[] }>> {
  if (id !== null && !tableIdSchema.safeParse(id).success) return INVALID;
  if (id === null) {
    const v = validTableValues(values);
    if (!v.ok) return v;
    return withSettings(async (deps) => afterWrite(TAGS.tables, await createTable(v.data, deps)));
  }
  const b = looseBase(TABLE_SCHEMA, base);
  if (!b.ok) return INVALID;
  const v = validTableValues(values, b.data);
  if (!v.ok) return v;
  return withSettings(async (deps) => afterWrite(TAGS.tables, await saveTable(id, v.data, b.data, deps)));
}

export async function moveTableAction(id: string, direction: "up" | "down"): Promise<SettingsResponse<{ id: string; moved: boolean }>> {
  if (!tableIdSchema.safeParse(id).success || (direction !== "up" && direction !== "down")) return INVALID;
  return withSettings(async (deps) => afterWrite(TAGS.tables, await moveTable(id, direction, deps)));
}

// ── Config (Datos del local) ──────────────────────────────────────────────────────────────────────────

/**
 * Saves one block of Datos del local (`group`: bookings, contact, hours, featured) with the same rules as buildConfig
 * (checked by the editor under the lock).
 * `base` is what the form opened with: only what the person changed is written.
 */
export async function saveConfigAction(group: string, values: Values, base: Values): Promise<SettingsResponse<{ changed: string[] }>> {
  const g = typeof group === "string" ? configGroup(group) : undefined;
  if (!g) return INVALID;
  const b = looseBase(g.schema, base);
  if (!b.ok) return INVALID;
  return withSettings(async (deps) => {
    // The signature dish: one of the menu's dishes (the editor also allows the one the sheet has, read under the lock).
    let dishes: string[] = [];
    if (g.schema.fields.some((f) => f.options === "dishes")) {
      const menu = await (await getRepos()).menu.readMenu();
      if (!menu.ok) return { ok: false, error: "service_unavailable" };
      dishes = menu.data.dishes.map((d) => d.id);
    }
    return afterWrite(TAGS.config, await saveConfig(g.id, values, b.data, deps, dishes));
  });
}
