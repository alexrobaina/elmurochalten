// The settings editor (AD-21, part 3b): the only functions that write Horarios, Mesas and Config. All take the
// `reservas` lock, because availability reads these tabs uncached inside it (AD-3): a booking is never decided halfway
// through a change. Inside the lock: an uncached read, rows found by identity (day + time, `id`, `clave`) and re-read,
// columns by header, and only the cells the person changed against what the form opened with (AD-13, AD-14).
import { isImageKey, image, images } from "@/content/images";
import { UPDATE_MS, hasTimeToWrite, withLock, type LockDeps } from "@/features/bookings/lock";
import type { Table } from "@/features/bookings/types";
import { changedCells, columnsOf, invalidColumns, zodOf, type EntitySchema, type FieldValue, type Values } from "@/features/content/schema";
import { buildConfig, configValueToStore, readConfigValue } from "@/features/config/service";
import { INTEGER_KEYS, type ConfigKey, type ConfigRow } from "@/features/config/types";
import { log } from "@/lib/log";
import type { ScheduleKey, SettingsCells, SettingsRead, SettingsWriter } from "./port";
import {
  CONFIG_SCHEMA,
  SCHEDULE_ACTIVE_SCHEMA,
  SCHEDULE_SCHEMA,
  TABLE_ID,
  TABLE_NEW_SCHEMA,
  TABLE_SCHEMA,
  WEEKDAY_OPTIONS,
  configGroup,
  tableRuleColumns,
} from "./schemas";

export const SETTINGS_EDIT_ERRORS = ["invalid_data", "not_found", "busy_retry", "service_unavailable"] as const;
export type SettingsEditError = (typeof SETTINGS_EDIT_ERRORS)[number];
/** `reason: "duplicate"`: that time (or table id) already exists; `fields` says which field. */
export type SettingsErrorDetail = { fields?: string[]; reason?: "duplicate" };
export type SettingsEditFailure = { ok: false; error: SettingsEditError; detail?: SettingsErrorDetail };
export type SettingsEditResult<T> = { ok: true; data: T } | SettingsEditFailure;

export type SettingsEditorDeps = LockDeps & { writer: SettingsWriter };

type Checked = { ok: true; data: Values } | { ok: false; error: "invalid_data"; detail?: SettingsErrorDetail };

const failure = (error: SettingsEditError, detail?: SettingsErrorDetail): SettingsEditFailure => (detail ? { ok: false, error, detail } : { ok: false, error });

// ── Values: what the forms edit, by column ────────────────────────────────────────────────────────────

/** A table's values. A name equal to the parser's default ("Mesa 7") shows empty: empty means that name. */
export function tableValues(t: Table): Values {
  return {
    nombre: t.name === `Mesa ${t.id}` ? "" : t.name,
    min_personas: t.minPartySize,
    max_personas: t.maxPartySize,
    activo: t.active,
    web: t.web,
    compartida: t.shared,
    foto: t.photo ?? "",
  };
}

/**
 * The Config values the panel edits: integers and `idiomas` as the site uses them (the default if missing or invalid,
 * AD-16), the rest as written in the sheet (an invalid WhatsApp shows, so it can be fixed).
 */
export function configValues(rows: ConfigRow[]): Values {
  const config = buildConfig(rows);
  const raw = new Map<string, string>();
  for (const r of rows) if (!raw.has(r.clave)) raw.set(r.clave, r.valor.trim());
  const v: Values = {};
  for (const c of columnsOf(CONFIG_SCHEMA)) v[c] = (INTEGER_KEYS as readonly string[]).includes(c) ? (config[c as ConfigKey] as number) : (raw.get(c) ?? "");
  // The site's languages as the site reads them (empty = es, en, fr; unknown codes dropped): what the checkboxes show.
  v.idiomas = config.idiomas.join(",");
  return v;
}

/** Manifest photos a table can take: El Muro's or Lenga's, with variants (the mail sends a 600 px JPEG, AD-6). */
export function tablePhotoKeys(): string[] {
  return Object.keys(images).filter((k) => isImageKey(k) && image(k).origin !== "reference" && !!image(k).variants);
}

// ── Validation of what the forms send ─────────────────────────────────────────────────────────────────

const checked = (schema: EntitySchema, values: unknown, ctx: Parameters<typeof zodOf>[1]): Checked => {
  const v = zodOf(schema, ctx).safeParse(values);
  return v.success ? { ok: true, data: v.data as Values } : { ok: false, error: "invalid_data", detail: { fields: invalidColumns(v.error) } };
};

/** A new arrival time: a day of the week, HH:mm and its checkbox. */
export const validNewSchedule = (values: unknown) => checked(SCHEDULE_SCHEMA, values, { options: { weekdays: WEEKDAY_OPTIONS } });

/** An existing time's checkbox. */
export const validScheduleActive = (values: unknown) => checked(SCHEDULE_ACTIVE_SCHEMA, values, {});

/**
 * A table's form. New (no `base`): every cell's rules, a valid `id` (TABLE_ID, chosen once) and the Mesas rules. Edit:
 * only the cells the person changed against `base` are checked (an untouched value typed in the sheet, outside the
 * form's limits, never blocks a save; it isn't written either); the Mesas rules run in saveTable, on the resulting row.
 */
export function validTableValues(values: unknown, base?: Values): Checked {
  if (!values || typeof values !== "object") return { ok: false, error: "invalid_data" };
  const v = values as Record<string, unknown>;
  const schema = base ? { ...TABLE_SCHEMA, fields: TABLE_SCHEMA.fields.filter((f) => v[f.name] !== base[f.name]) } : TABLE_NEW_SCHEMA;
  const r = checked(schema, values, { options: { tablePhotos: tablePhotoKeys() }, valid: { id: (x) => TABLE_ID.test(x) } });
  if (!r.ok) return r;
  if (base) return { ok: true, data: { ...pick(TABLE_SCHEMA, base), ...r.data } };
  const rules = tableRuleColumns(r.data);
  return rules.length ? { ok: false, error: "invalid_data", detail: { fields: rules } } : r;
}

/** Config rules that need the server (phone library): the same ones buildConfig reads the sheet with. */
const CONFIG_RULES: Record<string, (v: string) => boolean> = {
  whatsapp: (v) => readConfigValue("whatsapp", v).ok,
  instagram: (v) => readConfigValue("instagram", v).ok,
  mail_restaurante: (v) => readConfigValue("mail_restaurante", v).ok,
};

/** One block of Datos del local. `dishes`: the ids the signature dish can be (the menu's). */
export function validConfigValues(group: string, values: unknown, ctx: { dishes: readonly string[] }): Checked {
  const g = configGroup(group);
  if (!g) return { ok: false, error: "invalid_data" };
  return checked(g.schema, values, { options: { dishes: ctx.dishes }, valid: CONFIG_RULES });
}

/**
 * The form's base (what it opened with): only compared, never written, so any value of the right kind does, even a
 * cell typed by hand that breaks the rules (otherwise it could never be saved again).
 */
export function looseBase(schema: EntitySchema, base: unknown): Checked {
  if (!base || typeof base !== "object") return { ok: false, error: "invalid_data" };
  const b = base as Record<string, unknown>;
  const out: Values = {};
  for (const c of columnsOf(schema)) {
    const x = b[c];
    if (typeof x === "boolean" || (typeof x === "number" && Number.isFinite(x)) || (typeof x === "string" && x.length <= 1000)) out[c] = x;
    else return { ok: false, error: "invalid_data" };
  }
  return { ok: true, data: out };
}

/** Only the schema's columns. */
const pick = (schema: EntitySchema, values: Values): Values => Object.fromEntries(columnsOf(schema).filter((c) => c in values).map((c) => [c, values[c]]));

// ── Operations ────────────────────────────────────────────────────────────────────────────────────────

/**
 * Runs an operation under the `reservas` lock with its uncached read. Lock busy (a booking writing): `busy_retry`.
 * Spreadsheet down, exception or no time left in the budget: `service_unavailable`.
 */
async function operate<T>(deps: SettingsEditorDeps, event: string, fn: (read: SettingsRead, start: number) => Promise<SettingsEditResult<T>>): Promise<SettingsEditResult<T>> {
  let r: { acquired: false } | { acquired: true; value: SettingsEditResult<T> };
  try {
    r = await withLock(
      deps,
      async (start) => {
        const read = await deps.writer.readForWrite();
        if (!read.ok) return failure("service_unavailable");
        return fn(read.data, start);
      },
      "reservas",
    );
  } catch (error) {
    log({ event: `${event}_failed`, error });
    return failure("service_unavailable");
  }
  if (!r.acquired) return failure("busy_retry");
  if (!r.value.ok) {
    if (r.value.error === "service_unavailable") log({ event: `${event}_failed` });
    return r.value;
  }
  log({ event });
  return r.value;
}

const noTime = (deps: SettingsEditorDeps, start: number) => !hasTimeToWrite(deps, start, UPDATE_MS);
/** For the writer to ask again after an extra read (rows someone moved): room left for the write itself. */
const stillTime = (deps: SettingsEditorDeps, start: number) => () => hasTimeToWrite(deps, start);

/** The rows with that day + time (a time typed twice in the sheet: all of them). */
const findSchedules = (read: SettingsRead, key: ScheduleKey) => read.schedules.filter((s) => s.weekday === key.weekday && s.time === key.time);
const keyText = (key: ScheduleKey) => `${key.weekday}|${key.time}`;

/**
 * Turns an existing arrival time on or off (`activo`), in every row with that day + time. Only if the person changed it
 * and the sheet differs (typed twice: it counts as on if any row is, like what the widget offers).
 */
export function saveSchedule(key: ScheduleKey, values: Values, base: Values, deps: SettingsEditorDeps): Promise<SettingsEditResult<{ changed: string[] }>> {
  return operate(deps, "settings_schedule_saved", async (read, start) => {
    const rows = findSchedules(read, key);
    if (!rows.length) return failure("not_found");
    const cells = changedCells(SCHEDULE_ACTIVE_SCHEMA, { activo: rows.some((s) => s.active) }, pick(SCHEDULE_ACTIVE_SCHEMA, values), pick(SCHEDULE_ACTIVE_SCHEMA, base));
    const changed = Object.keys(cells);
    if (!changed.length) return { ok: true, data: { changed } };
    if (noTime(deps, start)) return failure("service_unavailable");
    const w = await deps.writer.updateSchedules([{ key, cells }], stillTime(deps, start));
    return w.ok ? { ok: true, data: { changed } } : failure(w.error);
  });
}

/**
 * A new arrival time. The same day + time can't be there twice (not even in a row the parser skips): `invalid_data` on
 * `hora`, reason `duplicate`.
 */
export function addSchedule(values: Values, deps: SettingsEditorDeps): Promise<SettingsEditResult<ScheduleKey>> {
  return operate(deps, "settings_schedule_added", async (read, start) => {
    const key: ScheduleKey = { weekday: Number(values.dia_semana), time: String(values.hora) };
    if (read.scheduleKeys.includes(keyText(key))) return failure("invalid_data", { fields: ["hora"], reason: "duplicate" });
    if (noTime(deps, start)) return failure("service_unavailable");
    const w = await deps.writer.addSchedule({ dia_semana: key.weekday, hora: key.time, activo: values.activo === true });
    return w.ok ? { ok: true, data: key } : failure(w.error);
  });
}

/** Deletes an arrival time (every row with that day + time). Bookings already made for it stay as they are. */
export function deleteSchedule(key: ScheduleKey, deps: SettingsEditorDeps): Promise<SettingsEditResult<ScheduleKey>> {
  return operate(deps, "settings_schedule_deleted", async (read, start) => {
    if (!read.scheduleKeys.includes(keyText(key))) return failure("not_found");
    if (noTime(deps, start)) return failure("service_unavailable");
    const w = await deps.writer.deleteSchedule(key, stillTime(deps, start));
    return w.ok ? { ok: true, data: key } : failure(w.error);
  });
}

/**
 * Changes a table: only the columns the person changed that differ from the sheet now. The resulting row must keep the
 * Mesas rules (`min ≤ max`, a shared table has a photo), the same the parser applies.
 */
export function saveTable(id: string, values: Values, base: Values, deps: SettingsEditorDeps): Promise<SettingsEditResult<{ id: string; changed: string[] }>> {
  return operate(deps, "settings_table_saved", async (read, start) => {
    const table = read.tables.find((t) => t.id === id);
    if (!table) return failure("not_found");
    const current = tableValues(table);
    const cells = changedCells(TABLE_SCHEMA, current, pick(TABLE_SCHEMA, values), pick(TABLE_SCHEMA, base));
    const changed = Object.keys(cells);
    if (!changed.length) return { ok: true, data: { id, changed } };
    const rules = tableRuleColumns({ ...current, ...cells });
    if (rules.length) return failure("invalid_data", { fields: rules });
    if (noTime(deps, start)) return failure("service_unavailable");
    const w = await deps.writer.updateTables([{ id, cells: cells as SettingsCells }], stillTime(deps, start));
    return w.ok ? { ok: true, data: { id, changed } } : failure(w.error);
  });
}

/** A new table, last in order. Its `id` is unique (also among rows the parser skips) and never changes afterwards. */
export function createTable(values: Values, deps: SettingsEditorDeps): Promise<SettingsEditResult<{ id: string }>> {
  return operate(deps, "settings_table_created", async (read, start) => {
    const id = String(values.id ?? "").trim();
    if (read.tableIds.some((x) => x.toLowerCase() === id.toLowerCase())) return failure("invalid_data", { fields: ["id"], reason: "duplicate" });
    const rules = tableRuleColumns(values);
    if (rules.length) return failure("invalid_data", { fields: rules });
    const orden = read.tables.reduce((m, t) => Math.max(m, t.order), 0) + 1;
    if (noTime(deps, start)) return failure("service_unavailable");
    const w = await deps.writer.addTable({ ...(pick(TABLE_SCHEMA, values) as SettingsCells), id, orden });
    return w.ok ? { ok: true, data: { id } } : failure(w.error);
  });
}

/** The tables in display order: by `orden`, and by row on a tie. */
const inOrder = (tables: Table[]) => tables.map((x, i) => ({ x, i })).sort((a, b) => a.x.order - b.x.order || a.i - b.i).map((p) => p.x);

/**
 * Moves a table one place up or down: swaps `orden` with its neighbour. If any two tables share `orden` (typed by hand),
 * swapping could leave it in place or two places off, so the list is numbered 1…n with the move applied, writing only
 * the rows whose `orden` changes.
 */
export function moveTable(id: string, direction: "up" | "down", deps: SettingsEditorDeps): Promise<SettingsEditResult<{ id: string; moved: boolean }>> {
  return operate<{ id: string; moved: boolean }>(deps, "settings_table_moved", async (read, start) => {
    const list = inOrder(read.tables);
    const i = list.findIndex((t) => t.id === id);
    if (i < 0) return failure("not_found");
    const j = direction === "up" ? i - 1 : i + 1;
    if (j < 0 || j >= list.length) return { ok: true, data: { id, moved: false } };
    const a = list[i];
    const b = list[j];
    let changes: { id: string; cells: SettingsCells }[];
    const tie = new Set(list.map((t) => t.order)).size < list.length;
    if (!tie) {
      changes = [
        { id: a.id, cells: { orden: b.order } },
        { id: b.id, cells: { orden: a.order } },
      ];
    } else {
      const next = [...list];
      [next[i], next[j]] = [next[j], next[i]];
      changes = next.flatMap((t, k) => (t.order === k + 1 ? [] : [{ id: t.id, cells: { orden: k + 1 } }]));
    }
    if (noTime(deps, start)) return failure("service_unavailable");
    const w = await deps.writer.updateTables(changes, stillTime(deps, start));
    return w.ok ? { ok: true, data: { id, moved: true } } : failure(w.error);
  });
}

/** Config values as the panel stores them (WhatsApp as E.164, Instagram as the user), so equal values compare equal. */
function storedConfig(values: Values): Values {
  return Object.fromEntries(Object.entries(values).map(([k, v]) => [k, typeof v === "string" ? configValueToStore(k as ConfigKey, v) : v])) as Values;
}

/**
 * Saves one block of Datos del local: only the keys the person changed that differ from the sheet now, each one in its
 * `clave` row (created if the sheet doesn't have it). `values` are validated here, under the lock, with the rules of
 * buildConfig: the signature dish is one of `dishes` (the menu's) or the one the sheet already has.
 */
export function saveConfig(group: string, input: unknown, base: Values, deps: SettingsEditorDeps, dishes: readonly string[] = []): Promise<SettingsEditResult<{ changed: string[] }>> {
  return operate(deps, "settings_config_saved", async (read, start) => {
    const g = configGroup(group);
    if (!g) return failure("invalid_data");
    const current = storedConfig(configValues(read.config));
    const v = validConfigValues(g.id, input, { dishes: [...dishes, String(current.plato_destacado ?? "")].filter(Boolean) });
    if (!v.ok) return v;
    const values = v.data;
    const cells = changedCells(g.schema, current, storedConfig(pick(g.schema, values)), storedConfig(pick(g.schema, base)));
    const changed = Object.keys(cells);
    if (!changed.length) return { ok: true, data: { changed } };
    if (noTime(deps, start)) return failure("service_unavailable");
    const w = await deps.writer.upsertConfig(
      Object.entries(cells).map(([key, value]: [string, FieldValue]) => ({ key, value: typeof value === "number" ? value : String(value) })),
      stillTime(deps, start),
    );
    return w.ok ? { ok: true, data: { changed } } : failure(w.error);
  });
}
