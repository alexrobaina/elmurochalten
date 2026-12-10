// A single zod parser per tab (AD-13). Rows are read with UNFORMATTED_VALUE: numbers and
// checkboxes arrive as number and boolean. Columns are found by header, never by position (AD-14).
// Invalid rows are skipped, logged and kept in `problems` (for the panel's "Filas con problemas").
import { z } from "zod";
import type { Dish, MenuSection } from "@/features/menu/types";
import type { ConfigRow } from "@/features/config/types";
import type { Schedule } from "@/features/bookings/contract";
import type { BookingChanges } from "@/features/bookings/port";
import type { TextRow } from "@/features/texts/port";
import { TABLE_RULES } from "@/features/settings/schemas";
import { CLOSURE_STATUSES, BOOKING_STATUSES, SOURCES, type Closure, type Table, type RowProblem, type Booking } from "@/features/bookings/types";
import { isDate, isTime, fractionToTime } from "@/lib/dates";
import { LOCALES, type LocalizedText, type OtherLocale } from "@/lib/i18n";
import { log } from "@/lib/log";

export type Cell = string | number | boolean | null | undefined;
export type SheetValues = Cell[][];
export type Problem = RowProblem;
export type SheetRead<T> = { rows: T[]; problems: Problem[] };

export const SHEETS = {
  // One text column per locale (AD-9): `_es` required, the rest optional (empty = the Spanish text).
  Secciones: ["id", "orden", "nombre_es", "nombre_en", "nombre_fr", "nombre_de", "nombre_pt", "nombre_zh", "nombre_ru", "nombre_he", "visible"],
  Carta: [
    "id",
    "seccion_id",
    "orden",
    "nombre_es",
    "nombre_en",
    "nombre_fr",
    "nombre_de",
    "nombre_pt",
    "nombre_zh",
    "nombre_ru",
    "nombre_he",
    "descripcion_es",
    "descripcion_en",
    "descripcion_fr",
    "descripcion_de",
    "descripcion_pt",
    "descripcion_zh",
    "descripcion_ru",
    "descripcion_he",
    "precio",
    "foto",
    "veggie",
    "visible",
  ],
  Horarios: ["dia_semana", "hora", "activo"],
  Mesas: ["id", "nombre", "orden", "min_personas", "max_personas", "compartida", "web", "activo", "foto"],
  Config: ["clave", "valor"],
  Reservas: [
    "id",
    "fecha",
    "hora",
    "personas",
    "nombre",
    "telefono",
    "email",
    "idioma",
    "nota",
    "mesa_id",
    "compartida",
    "forzada",
    "llego_en",
    "liberada_en",
    "estado",
    "origen",
    "recordatorio_enviado",
    "aviso_error",
    "creado_en",
    "actualizado_en",
  ],
  Bloqueos: ["id", "desde", "hasta", "hora_desde", "hora_hasta", "motivo", "estado", "creado_por", "creado_en"],
  // Site texts edited from the panel (AD-21, part 2): one row per dictionary key, empty = the code text.
  Textos: ["clave", "texto_es", "texto_en", "texto_fr", "texto_de", "texto_pt", "texto_zh", "texto_ru", "texto_he"],
} as const;

export type SheetName = keyof typeof SHEETS;

const OTHER_LOCALES = LOCALES.filter((l): l is OtherLocale => l !== "es");
/** The columns of the locales added on 09/12/2026 (de, pt, zh, ru, he): a sheet without them still works in es/en/fr. */
const LOCALES_ADDED = ["de", "pt", "zh", "ru", "he"] as const satisfies readonly OtherLocale[];
const addedColumns = (...bases: string[]) => bases.flatMap((b) => LOCALES_ADDED.map((l) => `${b}_${l}`));

/** Columns that may be missing: translations, descriptions, photo and checkboxes (they take their default value). */
const OPTIONAL_COLUMNS = new Set<string>([
  ...["nombre", "descripcion"].flatMap((b) => OTHER_LOCALES.map((l) => `${b}_${l}`)),
  "descripcion_es",
  "foto",
  "veggie",
  "visible",
  "activo",
]);

/**
 * New Reservas columns (table bookings spec). An old sheet missing only these is still read,
 * but stays in "Filas con problemas" until `npm run sheet-template -- --migrate` is run (AD-2).
 */
export const NEW_COLUMNS: Partial<Record<SheetName, readonly string[]>> = {
  Reservas: ["mesa_id", "compartida", "forzada", "llego_en", "liberada_en"],
  // The five locales added on 09/12/2026 (AD-9): without them, those languages show the Spanish text.
  Secciones: addedColumns("nombre"),
  Carta: addedColumns("nombre", "descripcion"),
  Textos: addedColumns("texto"),
};

/** The newer locales' text columns (`nombre_de`, `texto_he`…): a spreadsheet not migrated yet may lack them. */
export const ADDED_LOCALE_COLUMNS: ReadonlySet<string> = new Set([...addedColumns("nombre", "descripcion", "texto")]);

/** Textos columns without which the tab counts as not migrated (the site keeps the code texts). */
export const TEXTS_REQUIRED_COLUMNS = SHEETS.Textos.filter((c) => !(NEW_COLUMNS.Textos ?? []).includes(c));

const isEmpty = (v: unknown) => v === null || v === undefined || (typeof v === "string" && v.trim() === "");

const slug = z
  .string()
  .trim()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug: minúsculas, números y guiones");

const optionalText = z.preprocess((v) => (isEmpty(v) ? undefined : String(v).trim()), z.string().optional());
const requiredText = z.preprocess((v) => (isEmpty(v) ? undefined : String(v).trim()), z.string());

/** Unformatted integer: 40000 or "40000". "$ 40.000" isn't valid (AD-13). */
const integer = z.preprocess(
  (v) => (typeof v === "string" && /^\d+$/.test(v.trim()) ? Number(v.trim()) : v),
  z.number().int().nonnegative(),
);

/** Checkbox: TRUE/FALSE. Empty takes the default value. */
const checkbox = (fallback: boolean) =>
  z.preprocess((v) => {
    if (isEmpty(v)) return fallback;
    if (typeof v === "string") {
      const s = v.trim().toUpperCase();
      if (s === "TRUE" || s === "VERDADERO") return true;
      if (s === "FALSE" || s === "FALSO") return false;
    }
    return v;
  }, z.boolean());

const time = z.preprocess((v) => {
  if (typeof v === "number") return fractionToTime(v) ?? v;
  // "9:00" → "09:00"; "19:30:00" (cell with time format) → "19:30".
  if (typeof v === "string") return v.trim().replace(/^(\d):/, "0$1:").replace(/^(\d{2}:\d{2}):\d{2}$/, "$1");
  return v;
}, z.string().refine(isTime, "hora HH:mm"));

/** Undoes the ' that safeCell prepends to free text starting with = + - @. */
export const stripQuote = (s: string) => s.replace(/^'(?=[=+\-@])/, "");
const stripQuoteOptional = (s: string | undefined) => (s === undefined ? s : stripQuote(s));

/** `nombre_en`, `nombre_fr`… (every locale but Spanish): optional texts. */
const otherTexts = (base: string) => Object.fromEntries(OTHER_LOCALES.map((l) => [`${base}_${l}`, optionalText])) as Record<string, typeof optionalText>;

/** A localized spreadsheet text from its `_<locale>` columns. Free text: the ' of safeCell is undone (AD-13). */
function localizedOf(data: Record<string, unknown>, base: string, es: string): LocalizedText {
  const text: LocalizedText = { es: stripQuote(es) };
  for (const l of OTHER_LOCALES) text[l] = stripQuoteOptional(data[`${base}_${l}`] as string | undefined);
  return text;
}

const sectionSchema = z
  .object({ id: slug, orden: integer, nombre_es: requiredText, ...otherTexts("nombre"), visible: checkbox(true) })
  .transform((s): MenuSection => ({
    id: s.id,
    order: s.orden,
    // Free text: people and the panel write it, and the panel goes through safeCell (AD-13).
    name: localizedOf(s, "nombre", s.nombre_es),
    visible: s.visible,
  }));

const dishSchema = z
  .object({
    id: slug,
    seccion_id: slug,
    orden: integer,
    nombre_es: requiredText,
    ...otherTexts("nombre"),
    descripcion_es: optionalText,
    ...otherTexts("descripcion"),
    precio: integer,
    foto: optionalText,
    veggie: checkbox(false),
    visible: checkbox(true),
  })
  .transform((p): Dish => ({
    id: p.id,
    sectionId: p.seccion_id,
    order: p.orden,
    name: localizedOf(p, "nombre", p.nombre_es),
    description: p.descripcion_es ? localizedOf(p, "descripcion", p.descripcion_es) : undefined,
    price: p.precio,
    photo: p.foto,
    veggie: p.veggie,
    visible: p.visible,
  }));

const scheduleSchema = z
  .object({
    dia_semana: z.preprocess((v) => (typeof v === "string" && /^\d$/.test(v.trim()) ? Number(v) : v), z.number().int().min(1).max(7)),
    hora: time,
    activo: checkbox(true),
  })
  .transform((h): Schedule => ({ weekday: h.dia_semana, time: h.hora, active: h.activo }));

/**
 * Identity of a Horarios row (AD-14): its day and time as the parser reads them ("1|18:00"), whatever the cells look
 * like (1 or "1"; "18:00", "18:00:00", a time-formatted fraction, or that fraction re-read as text). null: not a valid
 * day + time.
 */
export function scheduleKey(day: Cell, time: Cell): string | null {
  const t = typeof time === "string" && /^\d*\.\d+$|^0$/.test(time.trim()) ? Number(time) : time;
  const r = scheduleSchema.safeParse({ dia_semana: day, hora: t, activo: true });
  return r.success ? `${r.data.weekday}|${r.data.time}` : null;
}

/** Text typed by people that may arrive as a number (`Mesas.id` = 1). */
const id = z.preprocess((v) => (isEmpty(v) ? undefined : String(v).trim()), z.string().min(1).max(64));
const optionalId = z.preprocess((v) => (isEmpty(v) ? undefined : String(v).trim()), z.string().optional());
const date = z.preprocess((v) => (typeof v === "string" ? v.trim() : v), z.string().refine(isDate, "fecha YYYY-MM-DD"));
const optionalTime = z.preprocess((v) => (isEmpty(v) ? undefined : v), time.optional());
const withDefault = <T extends readonly [string, ...string[]]>(values: T, fallback: T[number]) =>
  z.preprocess((v) => (isEmpty(v) ? fallback : String(v).trim().toLowerCase()), z.enum(values));

const tableSchema = z
  .object({
    id,
    nombre: optionalText,
    orden: integer,
    min_personas: integer.pipe(z.number().min(1, "min_personas ≥ 1")),
    max_personas: integer,
    compartida: checkbox(false),
    web: checkbox(true),
    activo: checkbox(true),
    foto: optionalText,
  })
  // The same rules the panel's Ajustes checks before writing (features/settings/schemas.ts).
  .superRefine((m, ctx) => {
    for (const r of TABLE_RULES) if (!r.ok(m)) ctx.addIssue({ code: "custom", message: r.message, path: [r.column] });
  })
  .transform(
    (m): Table => ({
      id: m.id,
      // Free text: the panel writes it through safeCell (AD-13).
      name: m.nombre ? stripQuote(m.nombre) : `Mesa ${m.id}`,
      order: m.orden,
      minPartySize: m.min_personas,
      maxPartySize: m.max_personas,
      shared: m.compartida,
      web: m.web,
      active: m.activo,
      photo: m.foto,
    }),
  );

const bookingSchema = z
  .object({
    id,
    fecha: date,
    hora: time,
    personas: integer.pipe(z.number().min(1)),
    nombre: requiredText,
    telefono: requiredText,
    email: requiredText,
    idioma: withDefault(LOCALES, "es"),
    nota: optionalText,
    mesa_id: optionalId,
    compartida: checkbox(false),
    forzada: checkbox(false),
    llego_en: optionalText,
    liberada_en: optionalText,
    estado: withDefault(BOOKING_STATUSES, "confirmada"),
    origen: withDefault(SOURCES, "web"),
    recordatorio_enviado: optionalText,
    aviso_error: optionalText,
    creado_en: optionalText,
    actualizado_en: optionalText,
  })
  .transform(
    (r): Booking => ({
      id: r.id,
      date: r.fecha,
      time: r.hora,
      partySize: r.personas,
      name: stripQuote(r.nombre),
      phone: r.telefono,
      email: stripQuote(r.email),
      locale: r.idioma,
      note: stripQuoteOptional(r.nota),
      tableId: r.mesa_id ?? "",
      shared: r.compartida,
      forced: r.forzada,
      arrivedAt: r.llego_en,
      releasedAt: r.liberada_en,
      status: r.estado,
      source: r.origen,
      reminderSentAt: r.recordatorio_enviado,
      noticeError: stripQuoteOptional(r.aviso_error),
      createdAt: r.creado_en ?? "",
      updatedAt: r.actualizado_en ?? "",
    }),
  );

const closureSchema = z
  .object({
    id,
    desde: date,
    hasta: date,
    hora_desde: optionalTime,
    hora_hasta: optionalTime,
    motivo: optionalText,
    estado: withDefault(CLOSURE_STATUSES, "activo"),
    creado_por: optionalText,
    creado_en: optionalText,
  })
  .refine((b) => b.desde <= b.hasta, { message: "desde ≤ hasta", path: ["hasta"] })
  .refine((b) => !b.hora_desde || !b.hora_hasta || b.hora_desde < b.hora_hasta, { message: "hora_desde < hora_hasta", path: ["hora_hasta"] })
  .transform(
    (b): Closure => ({
      id: b.id,
      from: b.desde,
      to: b.hasta,
      fromTime: b.hora_desde,
      toTime: b.hora_hasta,
      reason: stripQuoteOptional(b.motivo),
      status: b.estado,
      createdBy: b.creado_por,
      createdAt: b.creado_en,
    }),
  );

/** A Textos row: the key as written and its texts per locale ("" = the code text). Unknown keys are dropped later (service). */
const textSchema = z
  .object({ clave: z.preprocess((v) => (isEmpty(v) ? undefined : String(v).trim()), z.string().min(1).max(64)), texto_es: optionalText, ...otherTexts("texto") })
  .transform(
    (t): TextRow =>
      ({
        key: t.clave,
        // Free text: the panel writes it through safeCell (AD-13).
        ...Object.fromEntries(LOCALES.map((l) => [l, stripQuote(String((t as Record<string, unknown>)[`texto_${l}`] ?? ""))])),
      }) as TextRow,
  );

const configSchema = z.object({
  clave: z.string().trim().min(1),
  // Free text the panel writes through safeCell (AD-13): the ' is undone here.
  valor: z.preprocess((v) => (isEmpty(v) ? "" : stripQuote(String(v))), z.string()),
}) satisfies z.ZodType<ConfigRow>;

/**
 * Header + rows → objects by column name. Empty rows are ignored, as are template rows that
 * only have checkboxes with no data (their only values are booleans).
 */
export function rowsToObjects(values: SheetValues): { row: number; data: Record<string, Cell> }[] {
  const [header = [], ...rows] = values;
  const columns = header.map((c) => String(c ?? "").trim().toLowerCase());
  return rows
    .map((f, i) => ({ row: i + 2, f }))
    .filter(({ f }) => f.some((c) => !isEmpty(c) && typeof c !== "boolean"))
    .map(({ row, f }) => ({ row, data: Object.fromEntries(columns.map((c, j) => [c, f[j]]).filter(([c]) => c)) }));
}

function parse<T>(sheet: SheetName, values: SheetValues, schema: z.ZodType<T>, uniqueBy?: (x: T) => string): SheetRead<T> {
  const rows: T[] = [];
  const problems: Problem[] = [];
  const seen = new Set<string>();
  const missing = SHEETS[sheet].filter((c) => !(values[0] ?? []).some((e) => String(e ?? "").trim().toLowerCase() === c));
  const newColumns = NEW_COLUMNS[sheet] ?? [];
  const required = missing.filter((c) => !OPTIONAL_COLUMNS.has(c) && !newColumns.includes(c));
  if (required.length) {
    const p = { sheet, row: 1, error: `faltan columnas: ${required.join(", ")}` };
    log({ event: "sheets_invalid_sheet", ...p });
    return { rows, problems: [p] };
  }
  const unmigrated = missing.filter((c) => newColumns.includes(c));
  if (unmigrated.length) problems.push({ sheet, row: 1, error: `faltan columnas nuevas: ${unmigrated.join(", ")} (correr npm run sheet-template -- --migrate)` });
  for (const { row, data } of rowsToObjects(values)) {
    const r = schema.safeParse(data);
    if (!r.success) {
      const error = r.error.issues.map((i) => `${i.path.join(".") || "fila"}: ${i.message}`).join("; ");
      problems.push({ sheet, row, error });
      continue;
    }
    const key = uniqueBy?.(r.data);
    if (key !== undefined) {
      if (seen.has(key)) {
        problems.push({ sheet, row, error: `id repetido: ${key}` });
        continue;
      }
      seen.add(key);
    }
    rows.push(r.data);
  }
  for (const p of problems) log({ event: "sheets_invalid_row", ...p });
  return { rows, problems };
}

export const parseSections = (v: SheetValues) => parse("Secciones", v, sectionSchema, (s) => s.id);
export const parseMenu = (v: SheetValues) => parse("Carta", v, dishSchema, (p) => p.id);
export const parseSchedules = (v: SheetValues) => parse("Horarios", v, scheduleSchema);
export const parseConfig = (v: SheetValues) => parse("Config", v, configSchema, (c) => c.clave);
export const parseTables = (v: SheetValues) => parse("Mesas", v, tableSchema, (m) => m.id);
export const parseBookings = (v: SheetValues) => parse("Reservas", v, bookingSchema, (r) => r.id);
export const parseClosures = (v: SheetValues) => parse("Bloqueos", v, closureSchema, (b) => b.id);
export const parseTexts = (v: SheetValues) => parse("Textos", v, textSchema, (t) => t.key);

/**
 * Free text to write with RAW (AD-13): anything starting with = + - @ gets a leading ' so Sheets
 * never takes it as a formula. Dates, times, phones and ids go as text in text-formatted columns.
 */
export function safeCell(v: string | number | boolean | undefined | null): string | number | boolean {
  if (v === undefined || v === null) return "";
  if (typeof v !== "string") return v;
  return /^[=+\-@]/.test(v) ? `'${v}` : v;
}

/**
 * Secciones and Carta cells written from the panel (AD-21): every text goes through safeCell. Ids are slugs and `foto`
 * a key or URL, so they never start with = + - @ and stay as they are.
 */
export function menuCellsToSheet(cells: Record<string, string | number | boolean>): Record<string, string | number | boolean> {
  return Object.fromEntries(Object.entries(cells).map(([k, v]) => [k, safeCell(v)]));
}

/**
 * Horarios, Mesas and Config cells written from the panel's Ajustes (AD-21, part 3b): text through safeCell. Except a
 * Config `whatsapp` value: an E.164 phone already validated, structured like Reservas.telefono, whose "+" would get a '.
 */
export function settingsCellsToSheet(cells: Record<string, string | number | boolean>, structured = false): Record<string, string | number | boolean> {
  return Object.fromEntries(Object.entries(cells).map(([k, v]) => [k, structured ? v : safeCell(v)]));
}

/** Textos cells written from the panel (AD-21): every text through safeCell. Keys are dictionary keys (`h.lede`). */
export const textCellsToSheet = (cells: Record<string, string>): Record<string, string> =>
  Object.fromEntries(Object.entries(cells).map(([k, v]) => [k, String(safeCell(v))]));

/** A booking as cells, by column name (the adapter orders them by the real header). */
export function bookingToCells(r: Booking): Record<(typeof SHEETS)["Reservas"][number], string | number | boolean> {
  return {
    id: r.id,
    fecha: r.date,
    hora: r.time,
    personas: r.partySize,
    nombre: safeCell(r.name),
    // Validated E.164: not free text (and the column is text-formatted).
    telefono: r.phone,
    email: safeCell(r.email),
    idioma: r.locale,
    nota: safeCell(r.note),
    mesa_id: r.tableId,
    compartida: r.shared,
    forzada: r.forced,
    llego_en: r.arrivedAt ?? "",
    liberada_en: r.releasedAt ?? "",
    estado: r.status,
    origen: r.source,
    recordatorio_enviado: r.reminderSentAt ?? "",
    aviso_error: safeCell(r.noticeError),
    creado_en: r.createdAt,
    actualizado_en: r.updatedAt,
  };
}

/** Reservas column of each field that can be changed. */
export const BOOKING_COLUMN = {
  status: "estado",
  noticeError: "aviso_error",
  updatedAt: "actualizado_en",
  date: "fecha",
  time: "hora",
  partySize: "personas",
  name: "nombre",
  phone: "telefono",
  email: "email",
  note: "nota",
  tableId: "mesa_id",
  shared: "compartida",
  forced: "forzada",
  arrivedAt: "llego_en",
  releasedAt: "liberada_en",
  reminderSentAt: "recordatorio_enviado",
} as const satisfies Record<keyof BookingChanges, (typeof SHEETS)["Reservas"][number]>;

/**
 * Reservas free text: typed by a person and may start with = + - @, so it goes through safeCell
 * (AD-13). The rest (date, time, E.164 phone, ids, timestamps, checkboxes, integers) is structured and goes
 * as is: a leading `'` would break, for example, the phone's `+54…`.
 */
const BOOKING_FREE_TEXT = new Set<keyof BookingChanges>(["name", "email", "note", "noticeError"]);

/** A booking's changes as cells by column name. `undefined` and `""` clear the cell. */
export function changesToCells(changes: BookingChanges): Record<string, string | number | boolean> {
  const cells: Record<string, string | number | boolean> = {};
  for (const [field, value] of Object.entries(changes) as [keyof BookingChanges, string | number | boolean | undefined][]) {
    const column = BOOKING_COLUMN[field];
    if (!column) continue;
    cells[column] = BOOKING_FREE_TEXT.has(field) ? safeCell(value as string | undefined) : (value ?? "");
  }
  return cells;
}

/** A closure as cells, by column name. `motivo` is free text. */
export function closureToCells(b: Closure): Record<(typeof SHEETS)["Bloqueos"][number], string> {
  return {
    id: b.id,
    desde: b.from,
    hasta: b.to,
    hora_desde: b.fromTime ?? "",
    hora_hasta: b.toTime ?? "",
    motivo: String(safeCell(b.reason)),
    estado: b.status,
    creado_por: b.createdBy ?? "",
    creado_en: b.createdAt ?? "",
  };
}
