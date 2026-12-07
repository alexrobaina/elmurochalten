// Un único parser zod por hoja (AD-13). Las filas se leen con UNFORMATTED_VALUE: números y
// casillas llegan como number y boolean. Las columnas se ubican por encabezado, nunca por posición (AD-14).
// Las filas inválidas se saltean, se registran y quedan en `problemas` (para "Filas con problemas" del panel).
import { z } from "zod";
import type { Dish, MenuSection } from "@/features/menu/types";
import type { ConfigRow } from "@/features/config/types";
import type { Schedule } from "@/features/bookings/contract";
import type { BookingChanges } from "@/features/bookings/port";
import { CLOSURE_STATUSES, BOOKING_STATUSES, SOURCES, type Closure, type Table, type RowProblem, type Booking } from "@/features/bookings/types";
import { isDate, isTime, fractionToTime } from "@/lib/dates";
import { LOCALES } from "@/lib/i18n";
import { log } from "@/lib/log";

export type Cell = string | number | boolean | null | undefined;
export type SheetValues = Cell[][];
export type Problem = RowProblem;
export type SheetRead<T> = { rows: T[]; problems: Problem[] };

export const SHEETS = {
  Secciones: ["id", "orden", "nombre_es", "nombre_en", "nombre_fr", "visible"],
  Carta: [
    "id",
    "seccion_id",
    "orden",
    "nombre_es",
    "nombre_en",
    "nombre_fr",
    "descripcion_es",
    "descripcion_en",
    "descripcion_fr",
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
} as const;

export type SheetName = keyof typeof SHEETS;

/** Columnas que pueden faltar: traducciones, descripciones, foto y casillas (toman su valor por defecto). */
const OPTIONAL_COLUMNS = new Set<string>(["nombre_en", "nombre_fr", "descripcion_es", "descripcion_en", "descripcion_fr", "foto", "veggie", "visible", "activo"]);

/**
 * Columnas nuevas de Reservas (spec de reservas por mesas). Una hoja vieja a la que solo le faltan estas se lee
 * igual, pero queda en "Filas con problemas" hasta que se corra `npm run sheet-template -- --migrate` (AD-2).
 */
export const NEW_COLUMNS: Partial<Record<SheetName, readonly string[]>> = {
  Reservas: ["mesa_id", "compartida", "forzada", "llego_en", "liberada_en"],
};

const isEmpty = (v: unknown) => v === null || v === undefined || (typeof v === "string" && v.trim() === "");

const slug = z
  .string()
  .trim()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug: minúsculas, números y guiones");

const optionalText = z.preprocess((v) => (isEmpty(v) ? undefined : String(v).trim()), z.string().optional());
const requiredText = z.preprocess((v) => (isEmpty(v) ? undefined : String(v).trim()), z.string());

/** Entero sin formato: 40000 o "40000". "$ 40.000" no es válido (AD-13). */
const integer = z.preprocess(
  (v) => (typeof v === "string" && /^\d+$/.test(v.trim()) ? Number(v.trim()) : v),
  z.number().int().nonnegative(),
);

/** Casilla de verificación: TRUE/FALSE. Vacía toma el valor por defecto. */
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
  // "9:00" → "09:00"; "19:30:00" (celda con formato de hora) → "19:30".
  if (typeof v === "string") return v.trim().replace(/^(\d):/, "0$1:").replace(/^(\d{2}:\d{2}):\d{2}$/, "$1");
  return v;
}, z.string().refine(isTime, "hora HH:mm"));

const sectionSchema = z
  .object({ id: slug, orden: integer, nombre_es: requiredText, nombre_en: optionalText, nombre_fr: optionalText, visible: checkbox(true) })
  .transform((s): MenuSection => ({
    id: s.id,
    order: s.orden,
    name: { es: s.nombre_es, en: s.nombre_en, fr: s.nombre_fr },
    visible: s.visible,
  }));

const dishSchema = z
  .object({
    id: slug,
    seccion_id: slug,
    orden: integer,
    nombre_es: requiredText,
    nombre_en: optionalText,
    nombre_fr: optionalText,
    descripcion_es: optionalText,
    descripcion_en: optionalText,
    descripcion_fr: optionalText,
    precio: integer,
    foto: optionalText,
    veggie: checkbox(false),
    visible: checkbox(true),
  })
  .transform((p): Dish => ({
    id: p.id,
    sectionId: p.seccion_id,
    order: p.orden,
    name: { es: p.nombre_es, en: p.nombre_en, fr: p.nombre_fr },
    description: p.descripcion_es ? { es: p.descripcion_es, en: p.descripcion_en, fr: p.descripcion_fr } : undefined,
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

/** Texto escrito por personas que puede llegar como número (`Mesas.id` = 1). */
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
  .refine((m) => m.min_personas <= m.max_personas, { message: "min_personas ≤ max_personas", path: ["max_personas"] })
  .refine((m) => !m.compartida || m.foto, { message: "una mesa compartida necesita foto", path: ["foto"] })
  .transform(
    (m): Table => ({
      id: m.id,
      name: m.nombre ?? `Mesa ${m.id}`,
      order: m.orden,
      minPartySize: m.min_personas,
      maxPartySize: m.max_personas,
      shared: m.compartida,
      web: m.web,
      active: m.activo,
      photo: m.foto,
    }),
  );

/** Deshace el ' que safeCell antepone al texto libre que empieza con = + - @. */
const stripQuote = (s: string) => s.replace(/^'(?=[=+\-@])/, "");
const stripQuoteOptional = (s: string | undefined) => (s === undefined ? s : stripQuote(s));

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

const configSchema = z.object({
  clave: z.string().trim().min(1),
  valor: z.preprocess((v) => (isEmpty(v) ? "" : String(v)), z.string()),
}) satisfies z.ZodType<ConfigRow>;

/**
 * Encabezado + filas → objetos por nombre de columna. Se ignoran las filas vacías y las de la plantilla que
 * solo tienen casillas sin datos (sus únicos valores son booleanos).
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
    log({ event: "sheets_hoja_invalida", ...p });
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
  for (const p of problems) log({ event: "sheets_fila_invalida", ...p });
  return { rows, problems };
}

export const parseSections = (v: SheetValues) => parse("Secciones", v, sectionSchema, (s) => s.id);
export const parseMenu = (v: SheetValues) => parse("Carta", v, dishSchema, (p) => p.id);
export const parseSchedules = (v: SheetValues) => parse("Horarios", v, scheduleSchema);
export const parseConfig = (v: SheetValues) => parse("Config", v, configSchema, (c) => c.clave);
export const parseTables = (v: SheetValues) => parse("Mesas", v, tableSchema, (m) => m.id);
export const parseBookings = (v: SheetValues) => parse("Reservas", v, bookingSchema, (r) => r.id);
export const parseClosures = (v: SheetValues) => parse("Bloqueos", v, closureSchema, (b) => b.id);

/**
 * Texto libre para escribir con RAW (AD-13): lo que empieza con = + - @ lleva un ' adelante para que Sheets
 * nunca lo tome como fórmula. Fechas, horas, teléfonos e ids van como texto en columnas con formato texto.
 */
export function safeCell(v: string | number | boolean | undefined | null): string | number | boolean {
  if (v === undefined || v === null) return "";
  if (typeof v !== "string") return v;
  return /^[=+\-@]/.test(v) ? `'${v}` : v;
}

/** Una Reserva en celdas, por nombre de columna (el adaptador las ordena según el encabezado real). */
export function bookingToCells(r: Booking): Record<(typeof SHEETS)["Reservas"][number], string | number | boolean> {
  return {
    id: r.id,
    fecha: r.date,
    hora: r.time,
    personas: r.partySize,
    nombre: safeCell(r.name),
    // E.164 validado: no es texto libre (y la columna tiene formato texto).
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

/** Columna de Reservas de cada campo que se puede cambiar. */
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
 * Texto libre de Reservas: lo escribe una persona y puede empezar con = + - @, así que pasa por safeCell
 * (AD-13). El resto (fecha, hora, teléfono E.164, ids, timestamps, casillas, enteros) es estructurado y va tal
 * cual: un `'` adelante rompería, por ejemplo, el `+54…` del teléfono.
 */
const BOOKING_FREE_TEXT = new Set<keyof BookingChanges>(["name", "email", "note", "noticeError"]);

/** Los cambios de una reserva como celdas por nombre de columna. `undefined` y `""` vacían la celda. */
export function changesToCells(changes: BookingChanges): Record<string, string | number | boolean> {
  const cells: Record<string, string | number | boolean> = {};
  for (const [field, value] of Object.entries(changes) as [keyof BookingChanges, string | number | boolean | undefined][]) {
    const column = BOOKING_COLUMN[field];
    if (!column) continue;
    cells[column] = BOOKING_FREE_TEXT.has(field) ? safeCell(value as string | undefined) : (value ?? "");
  }
  return cells;
}

/** Un Bloqueo en celdas, por nombre de columna. `motivo` es texto libre. */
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
