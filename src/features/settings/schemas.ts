// The panel's Ajustes screen (AD-21, part 3b): Horarios, Mesas and Config as declarative content schemas
// (features/content/schema.ts), from which the panel builds its forms and the server its zod validation. Plain data
// and pure functions with no server code: client components import it too.
import type { EntitySchema, Field, Values } from "@/features/content/schema";
import { LIMITS, type IntegerKey } from "@/features/config/types";

// ── Horarios (`dia_semana | hora | activo`, identity = day + time) ──────────────────────────────────────

/** 1 = Monday … 7 = Sunday (the spreadsheet's `dia_semana`). */
export const WEEKDAYS = [
  { value: 1, label: "Lunes" },
  { value: 2, label: "Martes" },
  { value: 3, label: "Miércoles" },
  { value: 4, label: "Jueves" },
  { value: 5, label: "Viernes" },
  { value: 6, label: "Sábado" },
  { value: 7, label: "Domingo" },
] as const;

/** The weekday select's options, as the form's strings ("1"…"7"). */
export const WEEKDAY_OPTIONS = WEEKDAYS.map((d) => String(d.value));

export const weekdayName = (n: number) => WEEKDAYS.find((d) => d.value === n)?.label ?? String(n);

/** A new arrival time. `dia_semana` is a select of the week (strings "1"…"7"). */
export const SCHEDULE_SCHEMA: EntitySchema = {
  name: "schedule",
  label: "Hora de llegada",
  fields: [
    { name: "dia_semana", label: "Día", type: "select", required: true, options: "weekdays", placeholder: "Elegí un día" },
    { name: "hora", label: "Hora de llegada", type: "time", required: true, help: "La hora a la que llega quien reserva. Ej.: 20:30." },
    { name: "activo", label: "Se ofrece en la web", type: "checkbox", default: true },
  ],
};

/** An existing arrival time: only its checkbox (day and time are its identity, they don't change). */
export const SCHEDULE_ACTIVE_SCHEMA: EntitySchema = { name: "schedule", label: "Hora de llegada", fields: [SCHEDULE_SCHEMA.fields[2]] };

// ── Mesas (identity = `id`) ─────────────────────────────────────────────────────────────────────────────

/** A table's `id`: a number or a short text ("7", "Barra"), written once and never changed (bookings copy it). */
export const TABLE_ID = /^[\p{L}\p{N}](?:[\p{L}\p{N} _-]{0,10}[\p{L}\p{N}])?$/u;

const TABLE_FIELDS: Field[] = [
  { name: "nombre", label: "Nombre", type: "text", max: 40, help: "Si lo dejás vacío, se llama Mesa y su número." },
  { name: "min_personas", label: "Mínimo de personas", type: "integer", required: true, min: 1, max: 100 },
  { name: "max_personas", label: "Máximo de personas", type: "integer", required: true, min: 1, max: 100 },
  { name: "activo", label: "Activa", type: "checkbox", default: true, help: "Las mesas no se borran: si ya no está, destildala." },
  { name: "web", label: "Se reserva por la web", type: "checkbox", default: true, help: "Si no, solo la asigna el equipo desde el panel." },
  {
    name: "compartida",
    label: "Compartida",
    type: "checkbox",
    default: false,
    help: "La comparten varios grupos hasta llenar sus lugares. Necesita foto: se la mostramos al cliente.",
  },
  { name: "foto", label: "Foto de la mesa", type: "select", options: "tablePhotos", empty: "Sin foto", placeholder: "Elegí una foto" },
];

/** An existing table. `id` and `orden` are managed by the editor, not the form. */
export const TABLE_SCHEMA: EntitySchema = { name: "table", label: "Mesa", fields: TABLE_FIELDS };

/** A new table: its `id` too, chosen once. */
export const TABLE_NEW_SCHEMA: EntitySchema = {
  name: "table",
  label: "Mesa",
  fields: [
    { name: "id", label: "Número de mesa", type: "text", required: true, max: 12, help: "Un número o un nombre corto. No se cambia después: las reservas lo guardan." },
    ...TABLE_FIELDS,
  ],
};

/** The table's values the rules look at. */
export type TableRuleValues = { min_personas: number; max_personas: number; compartida: boolean; foto?: string };

/**
 * The Mesas rules beyond each cell's own (`min_personas` ≥ 1 is the integer's minimum): the same ones the parser
 * applies to the sheet (adapters/sheets/parsers.ts) and the panel to what it writes.
 */
export const TABLE_RULES: { column: string; message: string; ok: (m: TableRuleValues) => boolean }[] = [
  { column: "max_personas", message: "min_personas ≤ max_personas", ok: (m) => m.min_personas <= m.max_personas },
  { column: "foto", message: "una mesa compartida necesita foto", ok: (m) => !m.compartida || !!m.foto },
];

/** Columns that break a Mesas rule, for values as the form has them. */
export function tableRuleColumns(v: Values): string[] {
  const m: TableRuleValues = { min_personas: Number(v.min_personas), max_personas: Number(v.max_personas), compartida: v.compartida === true, foto: String(v.foto ?? "") };
  return TABLE_RULES.filter((r) => !r.ok(m)).map((r) => r.column);
}

/** The largest party a web table takes (active and web), or 0: what `max_personas_reserva` should match (AD-4). */
export const largestWebTable = (tables: { active: boolean; web: boolean; maxPartySize: number }[]) =>
  Math.max(0, ...tables.filter((m) => m.active && m.web).map((m) => m.maxPartySize));

// ── Config (`clave | valor`, upsert by `clave`) ─────────────────────────────────────────────────────────

const integer = (name: IntegerKey, label: string, help: string): Field => ({ name, label, type: "integer", required: true, min: LIMITS[name][0], max: LIMITS[name][1], help });

/**
 * The Config keys the panel edits, by block. `panel_emails` and `carta_emails` are never here: they stay in the
 * spreadsheet, so nobody can lock themselves out from the panel.
 */
export const CONFIG_GROUPS: { id: string; label: string; schema: EntitySchema }[] = [
  {
    id: "bookings",
    label: "Reservas por la web",
    schema: {
      name: "config",
      label: "Reservas por la web",
      fields: [
        integer("max_personas_reserva", "Máximo de personas por reserva", "Los grupos más grandes reservan por WhatsApp."),
        integer("tolerancia_min", "Tolerancia (minutos)", "Cuánto se guarda la mesa después de la hora. Sale en los mails."),
        integer("dias_reserva_max", "Días hacia adelante", "Hasta cuántos días antes se puede reservar."),
        integer("minutos_anticipacion_min", "Anticipación mínima (minutos)", "Ej.: 120 = no se reserva para dentro de menos de 2 horas."),
      ],
    },
  },
  {
    id: "contact",
    label: "Contacto",
    schema: {
      name: "config",
      label: "Contacto",
      fields: [
        { name: "mail_restaurante", label: "Mail de El Muro", type: "email", max: 120, help: "Si un cliente responde un mail de reserva, le llega acá." },
        { name: "whatsapp", label: "WhatsApp", type: "phone", max: 40, help: "Con característica. Ej.: 2962 12-3456." },
        { name: "instagram", label: "Instagram", type: "text", max: 80, help: "Tu usuario, con o sin @." },
      ],
    },
  },
  {
    id: "hours",
    label: "Horario de atención",
    schema: {
      name: "config",
      label: "Horario de atención",
      fields: [{ name: "horario_atencion", label: "Horario de atención", type: "text", localized: true, max: 120, help: "Como se lee en la web. Ej.: Todos los días de 12 a 23 h." }],
    },
  },
  {
    id: "languages",
    label: "Idiomas de la web",
    schema: {
      name: "config",
      label: "Idiomas de la web",
      fields: [
        {
          name: "idiomas",
          label: "Idiomas de la web",
          type: "locales",
          help: "El español siempre está. Un idioma apagado no aparece en el selector de la web ni en Google.",
        },
      ],
    },
  },
  {
    id: "featured",
    label: "Plato de la casa",
    schema: {
      name: "config",
      label: "Plato de la casa",
      fields: [{ name: "plato_destacado", label: "Plato de la casa", type: "select", options: "dishes", empty: "Ninguno", help: "Sale destacado en la portada." }],
    },
  },
];

/** Every Config column the panel edits. */
export const CONFIG_SCHEMA: EntitySchema = { name: "config", label: "Datos del local", fields: CONFIG_GROUPS.flatMap((g) => g.schema.fields) };

export const configGroup = (id: string) => CONFIG_GROUPS.find((g) => g.id === id);

/**
 * What the owner sees before saving (AD-4 and the signature dish): `max_personas_reserva` that doesn't match the largest
 * active web table, and a signature dish that doesn't show in the menu.
 */
export function configWarnings(values: Values, ctx: { largest: number; hiddenDishes: readonly string[] }): string[] {
  const out: string[] = [];
  if ("max_personas_reserva" in values) {
    const n = Number(values.max_personas_reserva);
    if (ctx.largest && Number.isInteger(n) && n > 0 && n !== ctx.largest)
      out.push(`La mesa web más grande es para ${ctx.largest}. Con ${n}, ${n > ctx.largest ? "la web ofrece lugares que ninguna mesa tiene" : "los grupos más grandes no pueden reservar por la web"}.`);
  }
  const dish = String(values.plato_destacado ?? "");
  if (dish && ctx.hiddenDishes.includes(dish)) out.push("Ese plato está oculto en la carta: la portada no lo muestra hasta que vuelva a verse.");
  return out;
}

/** AD-4 for a table being edited: the largest web table if this one is saved with these values. */
export function tableWarnings(values: Values, others: { active: boolean; web: boolean; maxPartySize: number }[], maxPerBooking: number): string[] {
  const max = Number(values.max_personas);
  if (!Number.isInteger(max)) return [];
  const largest = largestWebTable([...others, { active: values.activo === true, web: values.web === true, maxPartySize: max }]);
  if (!largest || largest === maxPerBooking) return [];
  return [`Con este cambio la mesa web más grande es para ${largest} y el máximo por reserva (Datos del local) es ${maxPerBooking}. Revisalo después de guardar.`];
}
