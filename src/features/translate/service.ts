// "Traducir lo que falta" (AD-21, part 3): fills in a panel form only the fields of the site's enabled languages (AD-9)
// that are empty and whose Spanish field has text. Nothing is saved here: the person reviews the form and taps Guardar as always. Every
// translation follows the same rules as a save (the save's cleaning and length, the Spanish text's `{placeholders}`,
// italics only where the Spanish has them) plus the caller's own check; one that breaks them is dropped and reported.
import {
  cleanText,
  columnOf,
  fieldMax,
  isLocalizedText,
  missingTranslations,
  placeholderMarks,
  sameMarks,
  type EntitySchema,
  type Field,
  type Values,
} from "@/features/content/schema";
import { DEFAULT_ENABLED, LOCALES, type Locale } from "@/lib/i18n";
import { log } from "@/lib/log";
import type { TargetLocale, TranslationField, Translator } from "./port";

export const TARGETS: TargetLocale[] = LOCALES.filter((l): l is TargetLocale => l !== "es");

export type TranslateError = "nothing_to_translate" | "translate_failed";
export type TranslateMissingResult = { ok: true; data: { values: Values; skipped: string[] } } | { ok: false; error: TranslateError };

/** Extra rule for one translated column (the site texts: the code text's rules). Returns why it can't be used, or null. */
export type TranslationCheck = (column: string, text: string) => string | null;

/** The fields to translate and, for each, its missing locales among `locales` (`missingTranslations` of that field alone). */
export function missingColumns(schema: EntitySchema, values: Values, locales: readonly Locale[] = DEFAULT_ENABLED): { field: Field; es: string; targets: TargetLocale[] }[] {
  return schema.fields.flatMap((f) => {
    if (!isLocalizedText(f)) return [];
    const targets = missingTranslations({ ...schema, fields: [f] }, values, locales).filter((l): l is TargetLocale => l !== "es");
    return targets.length ? [{ field: f, es: String(values[columnOf(f, "es")]).trim(), targets }] : [];
  });
}

const stars = (s: string) => s.split("*").length - 1;

/** What the model is told about a field, from its Spanish text. */
export function rulesOf(f: Field, es: string): string[] {
  const rules: string[] = [];
  const marks = [...new Set(placeholderMarks(es))];
  if (marks.length) rules.push(`Keep ${marks.join(", ")} exactly as written, braces included: the website replaces ${marks.length === 1 ? "it" : "them"} with a value.`);
  if (stars(es)) rules.push("Words between asterisks are shown in italics: put asterisks around the matching words of the translation.");
  else rules.push("Do not use asterisks.");
  if (f.type === "text") rules.push("A single line, no line breaks.");
  return rules;
}

/** Why a cleaned translation can't fill an empty field, or null: empty, the Spanish text's placeholders, its italics. */
export function translationRuleError(text: string, es: string): string | null {
  if (!text) return "empty";
  if (!sameMarks(text, es)) return "placeholders";
  const s = stars(text);
  if (stars(es) ? s === 0 || s % 2 : s) return "italics";
  return null;
}

/**
 * Translates the missing fields of a form (`values` already checked as a save would) into `locales` (the site's enabled
 * languages; es, en and fr by default). Returns only the columns that were empty and now have a translation that follows
 * the rules; `skipped` lists the ones it had to drop.
 */
export async function translateMissing(
  schema: EntitySchema,
  values: Values,
  translator: Translator,
  check?: TranslationCheck,
  locales: readonly Locale[] = DEFAULT_ENABLED,
): Promise<TranslateMissingResult> {
  const missing = missingColumns(schema, values, locales);
  if (!missing.length) return { ok: false, error: "nothing_to_translate" };
  const fields: TranslationField[] = missing.map((m) => ({ column: m.field.name, es: m.es, max: fieldMax(m.field), rules: rulesOf(m.field, m.es), targets: m.targets }));
  const targets = TARGETS.filter((l) => missing.some((m) => m.targets.includes(l)));
  let r;
  try {
    r = await translator.translate({ fields, targets });
  } catch (error) {
    log({ event: "translate_failed", error });
    return { ok: false, error: "translate_failed" };
  }
  if (!r.ok) return { ok: false, error: "translate_failed" };
  const out: Values = {};
  const skipped: string[] = [];
  for (const m of missing) {
    for (const l of m.targets) {
      const column = columnOf(m.field, l);
      // The save's cleaning and length (zodOf): control characters, line breaks in a one-line field, `max`.
      const cleaned = cleanText(fieldMax(m.field), m.field.type === "longtext").safeParse(r.data[column]);
      const problem = !cleaned.success ? "invalid_or_too_long" : (translationRuleError(cleaned.data, m.es) ?? (check ? check(column, cleaned.data) : null));
      if (problem || !cleaned.success) {
        log({ event: "translate_skipped", column, problem });
        skipped.push(column);
      } else out[column] = cleaned.data;
    }
  }
  log({ event: "translate_done", schema: schema.name, filled: Object.keys(out).length, skipped: skipped.length });
  return { ok: true, data: { values: out, skipped } };
}
