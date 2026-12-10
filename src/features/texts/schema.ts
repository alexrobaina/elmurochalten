// The form of one site text (AD-21, part 2), shared by the panel (client) and the server action: a single localized
// field whose columns are the Textos columns, plus the rules a text must follow to be shown (the server rejects what
// breaks them and the site drops it from the Textos tab). Plain data, no dictionary import: client components use it.
import type { EditableText } from "@/content/editable-texts";
import { columnOf, marksFit, OPTIONAL_MARKS, placeholderMarks, type EntitySchema, type Values } from "@/features/content/schema";
import { DEFAULT_ENABLED, LOCALES, type Locale } from "@/lib/i18n";

/** Longest text the panel accepts (and the site applies) when the key sets no tighter `max`. */
export const TEXT_MAX = 600;

export const textMax = (t: Pick<EditableText, "max">) => Math.min(t.max ?? TEXT_MAX, TEXT_MAX);

/** `texto_es`, `texto_en`… one column per locale. */
export function textSchema(t: Pick<EditableText, "label" | "long" | "max">): EntitySchema {
  return {
    name: "text",
    label: t.label,
    fields: [{ name: "texto", label: "Texto", type: t.long ? "longtext" : "text", localized: true, max: textMax(t) }],
  };
}

export const textColumn = (l: Locale) => columnOf(textSchema({ label: "" }).fields[0], l);

/**
 * Does this place render `*italics*`? Only the keys the site shows through emphasis() (the titles of a day, the menu,
 * the place, where we are and bookings), which are exactly those whose code text has asterisks. Anywhere else an
 * asterisk is printed as is.
 */
export const takesItalics = (code: string) => code.includes("*");

/**
 * Draft markers: the same rule as `draftTexts` in scripts/draft-guard-lib.mjs (keep them in sync). A text saved with
 * them reaches the prerendered HTML at the next production build and the draft guard fails the deploy (AD-11).
 */
const DRAFT_BRACKETS = /\[[^\][]{1,120}\]/;
const DRAFT_WORDS = /\b(d[eé]mo|boceto)\b/i;

/**
 * Locales whose text wasn't changed in a save that changed Spanish (the toast's "revisá inglés y francés"), among
 * `locales` (the site's enabled languages, AD-9).
 */
export function staleLocales(values: Values, base: Values, locales: readonly Locale[] = DEFAULT_ENABLED): Locale[] {
  const changed = (l: Locale) => String(values[textColumn(l)] ?? "") !== String(base[textColumn(l)] ?? "");
  if (!changed("es") || String(values[textColumn("es")] ?? "").trim() === "") return [];
  return LOCALES.filter((l) => l !== "es" && locales.includes(l) && !changed(l));
}

/** Locales left on the code text while Spanish is overridden (the list's "revisá EN y FR"), among `locales`. */
export function codeLocales(values: Values, locales: readonly Locale[] = DEFAULT_ENABLED): Locale[] {
  if (String(values[textColumn("es")] ?? "").trim() === "") return [];
  return LOCALES.filter((l) => l !== "es" && locales.includes(l) && String(values[textColumn(l)] ?? "").trim() === "");
}

const andList = (items: string[]) => (items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} y ${items[items.length - 1]}`);

/**
 * Why a non-empty text can't be shown in place of `code` (the code text in that locale), in panel words, or null.
 * The same rules on the server, in the panel and when the site reads the Textos tab.
 */
export function textRuleError(value: string, code: string, max = TEXT_MAX): string | null {
  if (value.length > max) return `Hasta ${max} letras.`;
  const allowed = placeholderMarks(code);
  // The OPTIONAL_MARKS ({idiomas}) may be left out; the rest are required.
  const need = allowed.filter((m) => !OPTIONAL_MARKS.has(m));
  const have = placeholderMarks(value);
  const missing = need.filter((m) => !have.includes(m));
  const extra = have.filter((m) => !allowed.includes(m));
  if (missing.length) return `Tiene que incluir ${andList(missing)}.`;
  if (extra.length) return allowed.length ? `Sacá ${andList(extra)}: solo puede llevar ${andList([...new Set(allowed)])}.` : `Sacá ${andList(extra)}: este texto no lleva llaves.`;
  if (have.filter((m) => !OPTIONAL_MARKS.has(m)).length !== need.length) return `Tiene que incluir ${andList(need)} una sola vez.`;
  if (!marksFit(value, code)) return `Poné ${andList([...new Set(have.filter((m) => OPTIONAL_MARKS.has(m)))])} una sola vez.`;
  const stars = value.split("*").length - 1;
  if (stars && !takesItalics(code)) return "Este texto no lleva cursiva: sacá los asteriscos.";
  if (stars % 2) return "Falta cerrar la cursiva: los asteriscos van de a pares.";
  if (DRAFT_BRACKETS.test(value)) return "Sacá los corchetes: en la web se ven como borrador.";
  const word = DRAFT_WORDS.exec(value)?.[0];
  if (word) return `Sacá «${word}»: en la web se ve como borrador.`;
  return null;
}

/** Why the server rejected a text, in panel words ("Tiene que incluir {n}."). `code`: the code text. */
export function textErrorText(value: string, code: string, max = TEXT_MAX): string {
  return textRuleError(value, code, max) ?? "Revisá este texto.";
}
