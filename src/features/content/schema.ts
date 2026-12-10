// Declarative content schemas (AD-21): what fields an editable entity has, from which the panel builds its form
// and the server its zod validation. The field `name` is the spreadsheet column (`nombre`); a localized field
// becomes one column per locale (`nombre_es`, `nombre_en`, `nombre_fr`, `nombre_de`…, AD-9). Reused by the menu editor (part 1), the site texts
// (part 2) and other clients. Plain data with no server code: client components import it too.
import { z } from "zod";
import { DEFAULT_ENABLED, LOCALES, parseLocaleList, type Locale } from "@/lib/i18n";

/** `locales`: which site languages are on (AD-9), as "es,en,de" (Spanish always first and always on). */
export type FieldType = "text" | "longtext" | "integer" | "checkbox" | "select" | "photo" | "time" | "email" | "phone" | "locales";

export type Field = {
  /** Column name, or its base if `localized` (`nombre` → `nombre_es`, `nombre_en`… one per locale). */
  name: string;
  /** Label in the panel (Spanish, AD-8). */
  label: string;
  type: FieldType;
  /** One column per locale. Only the Spanish one can be required: the site falls back to it (AD-9). */
  localized?: boolean;
  required?: boolean;
  /** Maximum length (text, longtext) or value (integer). */
  max?: number;
  /** Minimum value (integer). 0 by default. */
  min?: number;
  /** Value of a new entity (emptyValues). By default: texts empty, checkboxes TRUE only for `visible`. */
  default?: FieldValue;
  /** Select: the disabled first option shown when the value isn't among the options ("Elegí una sección"). */
  placeholder?: string;
  /** Optional select: the label of the empty choice ("Ninguno"). Without it, an optional select has no empty choice. */
  empty?: string;
  /** Short hint under the field. */
  help?: string;
  /** Select: the name of the option list the page provides (for example, the menu sections). */
  options?: string;
};

export type EntitySchema = { name: string; label: string; fields: Field[] };

export type FieldValue = string | number | boolean;
export type Values = Record<string, FieldValue>;

/** Section of the menu (Secciones tab). `id` and `orden` are managed by the editor, not the form. */
export const SECTION_SCHEMA: EntitySchema = {
  name: "section",
  label: "Sección",
  fields: [
    { name: "nombre", label: "Nombre", type: "text", localized: true, required: true, max: 60 },
    { name: "visible", label: "Se ve en la carta", type: "checkbox" },
  ],
};

/** Dish (Carta tab). `id` and `orden` are managed by the editor, not the form. */
export const DISH_SCHEMA: EntitySchema = {
  name: "dish",
  label: "Plato",
  fields: [
    { name: "nombre", label: "Nombre", type: "text", localized: true, required: true, max: 80 },
    {
      name: "descripcion",
      label: "Descripción",
      type: "longtext",
      localized: true,
      max: 280,
      help: "Opcional. Sin descripción, abajo del nombre van los otros idiomas.",
    },
    { name: "precio", label: "Precio", type: "integer", required: true, max: 10_000_000, help: "En pesos, sin $. Ej.: 40000 o 40.000." },
    { name: "seccion_id", label: "Sección", type: "select", required: true, options: "sections", placeholder: "Elegí una sección" },
    { name: "foto", label: "Foto", type: "photo" },
    { name: "veggie", label: "Veggie", type: "checkbox" },
    { name: "visible", label: "Se ve en la carta", type: "checkbox" },
  ],
};

export const columnOf = (f: Field, locale?: Locale) => (f.localized ? `${f.name}_${locale ?? "es"}` : f.name);

/** Every column the form edits, in order. */
export const columnsOf = (schema: EntitySchema): string[] =>
  schema.fields.flatMap((f) => (f.localized ? LOCALES.map((l) => columnOf(f, l)) : [f.name]));

/**
 * Columns to write (AD-14): those the person changed in the form (`next` differs from `base`, the values the form
 * opened with) and that differ from the spreadsheet now (`current`). A column changed in the spreadsheet meanwhile and
 * left alone in the form keeps the spreadsheet's value.
 */
export function changedCells(schema: EntitySchema, current: Values, next: Values, base: Values): Values {
  const cells: Values = {};
  for (const c of columnsOf(schema)) {
    if (!(c in next)) continue;
    if (next[c] !== base[c] && next[c] !== current[c]) cells[c] = next[c];
  }
  return cells;
}

/** Empty values for a new entity: the field's `default`, or texts empty and checkboxes TRUE for `visible` only. */
export function emptyValues(schema: EntitySchema): Values {
  const v: Values = {};
  for (const f of schema.fields) {
    for (const c of f.localized ? LOCALES.map((l) => columnOf(f, l)) : [f.name]) {
      v[c] = f.default ?? (f.type === "checkbox" ? f.name === "visible" : "");
    }
  }
  return v;
}

/** A localized text field (text or longtext): what gets translated and what "falta EN/FR" looks at. */
export const isLocalizedText = (f: Field) => !!f.localized && (f.type === "text" || f.type === "longtext");

/** Longest text a text field takes when the schema sets no `max`. */
export const fieldMax = (f: Field) => f.max ?? (f.type === "text" ? 120 : 1000);

/** Only the localized text fields of a schema, none of them required (what a translation reads and fills in). */
export const localizedTextSchema = (schema: EntitySchema): EntitySchema => ({
  ...schema,
  fields: schema.fields.filter(isLocalizedText).map((f) => ({ ...f, required: false })),
});

/** Text with no control characters other than line breaks (longtext) and trimmed. */
export const cleanText = (max: number, longtext: boolean) =>
  z
    .string()
    .max(max * 2)
    .transform((v) => (longtext ? v.replace(/\r\n?/g, "\n") : v.replace(/[\r\n]+/g, " ")).replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "").trim())
    .pipe(z.string().max(max));

/** Integer typed in the panel: 40000, "40000" or "40.000" (dots as thousands separators). Never below `min` (0). */
const integerValue = (max: number, min = 0) =>
  z.preprocess((v) => {
    if (typeof v === "number") return v;
    if (typeof v !== "string") return v;
    const s = v.trim().replace(/^\$\s*/, "");
    if (s === "") return undefined;
    return /^\d{1,3}(\.\d{3})+$/.test(s) ? Number(s.replace(/\./g, "")) : /^\d+$/.test(s) ? Number(s) : v;
  }, z.number().int().min(min).max(max));

export type ValidationContext = {
  /** Allowed values of each select, by its `options` name. */
  options?: Record<string, readonly string[]>;
  /** Is this a valid photo value? Empty ("") always is: no photo. */
  isPhoto?: (v: string) => boolean;
  /**
   * Reference text of a text column, by column (the site texts: the code text in that locale). A non-empty value must
   * carry exactly its `{placeholders}` (the OPTIONAL_MARKS may be left out).
   */
  reference?: Record<string, string>;
  /**
   * Extra rule of a column, by column, for what only the server knows (the Config rules of features/config, a phone
   * library the browser doesn't load). Empty values never reach it.
   */
  valid?: Record<string, (v: string) => boolean>;
};

/** A time as typed: "9:00" → "09:00"; HH:mm from 00:00 to 23:59. */
export const timeValue = z
  .string()
  .trim()
  .transform((v) => v.replace(/^(\d):/, "0$1:"))
  .pipe(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/));

/** A plausible email: something@domain.tld, with no spaces or list separators (also Config's mail_restaurante rule). */
export const isMail = (v: string) => /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(v);

/** The `{placeholders}` of a text, sorted, with repeats ("Hace {n} temporadas" → ["{n}"]). */
export const placeholderMarks = (text: string): string[] => (text.match(/\{\w+\}/g) ?? []).sort();

/** Does `text` carry exactly the placeholders of `reference` (same ones, same count, any order)? */
export const sameMarks = (text: string, reference: string) => placeholderMarks(text).join() === placeholderMarks(reference).join();

/**
 * Placeholders a site text may leave out: `{idiomas}` (the enabled languages' names, AD-9) was added to texts the owner
 * may already have rewritten without it, and a sentence without the list reads fine.
 */
export const OPTIONAL_MARKS: ReadonlySet<string> = new Set(["{idiomas}"]);
const count = (marks: string[], m: string) => marks.filter((x) => x === m).length;

/** `text` against a code text: its required placeholders exactly, the optional ones at most as often, nothing else. */
export function marksFit(text: string, reference: string): boolean {
  const have = placeholderMarks(text);
  const ref = placeholderMarks(reference);
  const required = (marks: string[]) => marks.filter((m) => !OPTIONAL_MARKS.has(m)).join();
  if (required(have) !== required(ref)) return false;
  return have.every((m) => !OPTIONAL_MARKS.has(m) || count(have, m) <= count(ref, m));
}

/**
 * zod object for a schema's columns. Unknown keys are dropped; every column must be present, except the translations
 * (a localized field's non-Spanish columns): an absent one is left out of the result, so it is neither checked nor
 * written (a form that only knows some languages, like one opened before a language was added, AD-9).
 */
export function zodOf(schema: EntitySchema, ctx: ValidationContext = {}) {
  const shape: Record<string, z.ZodType> = {};
  for (const f of schema.fields) {
    const columns = f.localized ? LOCALES.map((l) => [columnOf(f, l), l === "es"] as const) : ([[f.name, true]] as const);
    for (const [column, primary] of columns) {
      const required = !!f.required && primary;
      switch (f.type) {
        case "text":
        case "longtext": {
          const t = cleanText(fieldMax(f), f.type === "longtext");
          const reference = ctx.reference?.[column];
          const marked = reference === undefined ? t : t.refine((v) => v === "" || marksFit(v, reference));
          shape[column] = required ? marked.pipe(z.string().min(1)) : marked;
          break;
        }
        case "integer": {
          const n = integerValue(f.max ?? Number.MAX_SAFE_INTEGER, f.min);
          shape[column] = required ? n : z.union([z.literal("").transform(() => ""), n]);
          break;
        }
        case "checkbox":
          shape[column] = z.boolean();
          break;
        case "select": {
          const allowed = (f.options && ctx.options?.[f.options]) ?? null;
          // An optional select can be left empty (its `empty` choice); otherwise the value must be one of the options.
          const s = z.string().trim().max(64).refine((v) => (v === "" && !required) || (allowed ? allowed.includes(v) : true));
          shape[column] = required ? s.pipe(z.string().min(1)) : s;
          break;
        }
        case "time":
          shape[column] = required ? timeValue : z.union([z.literal(""), timeValue]);
          break;
        case "email":
        case "phone": {
          const s = z
            .string()
            .max(f.max ?? 120)
            .transform((v) => v.trim())
            .refine((v) => v === "" || (f.type === "email" ? isMail(v) : /^[+\d][\d\s().-]{5,}$/.test(v)));
          shape[column] = required ? s.pipe(z.string().min(1)) : s;
          break;
        }
        case "locales":
          // Only the built-in languages: an unknown code from the panel is invalid (the site would just ignore it).
          shape[column] = z
            .string()
            .max(200)
            .refine((v) => parseLocaleList(v).unknown.length === 0)
            .transform((v) => parseLocaleList(v).locales.join(","));
          break;
        case "photo":
          shape[column] = z
            .string()
            .trim()
            .max(400)
            .refine((v) => v === "" || (ctx.isPhoto ? ctx.isPhoto(v) : false));
          break;
      }
      const extra = ctx.valid?.[column];
      if (extra) shape[column] = shape[column].refine((v) => v === "" || (typeof v === "string" ? extra(v) : extra(String(v))));
      if (f.localized && !primary) shape[column] = shape[column].optional();
    }
  }
  return z.object(shape);
}

/** Columns with a problem in a zod error, without duplicates (for "Revisá 2 datos: …"). */
export const invalidColumns = (error: z.ZodError) => [...new Set(error.issues.map((i) => String(i.path[0])))];

/**
 * Locales with a missing translation of any filled-in localized text field ("falta EN/FR"). `locales`: the ones to look
 * at (the site's enabled languages; es, en and fr by default); a switched-off language is never "missing".
 */
export function missingTranslations(schema: EntitySchema, values: Values, locales: readonly Locale[] = DEFAULT_ENABLED): Locale[] {
  const missing = new Set<Locale>();
  for (const f of schema.fields) {
    if (!isLocalizedText(f)) continue;
    if (String(values[columnOf(f, "es")] ?? "").trim() === "") continue;
    for (const l of locales) if (l !== "es" && String(values[columnOf(f, l)] ?? "").trim() === "") missing.add(l);
  }
  return LOCALES.filter((l) => missing.has(l));
}
