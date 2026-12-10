// Site texts (AD-21, part 2): from the Textos rows to the overrides the site applies, and the per-text form schema the
// panel and the server share. Precedence: the sheet's text in the requested locale → the code text in that locale.
// Unknown or non-editable keys, and texts that break the rules below, are dropped (the code text stays) and logged.
import { dictionaries, type TextKey, type TextOverrides } from "@/content/dictionaries";
import { editableText, isEditableKey } from "@/content/editable-texts";
import { invalidColumns, zodOf, type Values } from "@/features/content/schema";
import { LOCALES, type Locale } from "@/lib/i18n";
import { log } from "@/lib/log";
import type { TextRow } from "./port";
import { textColumn, textMax, textRuleError, textSchema } from "./schema";

export { TEXT_MAX, textColumn, textSchema, staleLocales, codeLocales } from "./schema";

/** The code texts of a key, by column: the default the site shows and the reference for its `{placeholders}`. */
export function codeTexts(key: TextKey): Values {
  return Object.fromEntries(LOCALES.map((l) => [textColumn(l), dictionaries[l][key]]));
}

/** What the form edits: the sheet's texts ("" = the code text). */
export function textValues(row?: Partial<Pick<TextRow, Locale>>): Values {
  return Object.fromEntries(LOCALES.map((l) => [textColumn(l), row?.[l] ?? ""]));
}

type Checked = { ok: true; data: Values } | { ok: false; error: "invalid_data"; detail?: { fields: string[] } };

/**
 * Form values of an editable key, checked: no control characters and, for every non-empty text, the rules of
 * `textRuleError` (length for that place, the code text's `{placeholders}`, italics only where the site renders them,
 * no draft markers).
 */
export function validTextValues(key: string, values: unknown): Checked {
  const t = editableText(key);
  if (!t) return { ok: false, error: "invalid_data" };
  const code = codeTexts(t.key) as Record<string, string>;
  const v = zodOf(textSchema(t), { reference: code }).safeParse(values);
  if (!v.success) return { ok: false, error: "invalid_data", detail: { fields: invalidColumns(v.error) } };
  const data = v.data as Values;
  const fields = LOCALES.map(textColumn).filter((c) => data[c] !== undefined && String(data[c]) !== "" && textRuleError(String(data[c]), code[c], textMax(t)) !== null);
  return fields.length ? { ok: false, error: "invalid_data", detail: { fields } } : { ok: true, data };
}

/**
 * The form's base (what it opened with): only compared, never written, so any strings do, even a cell typed by
 * hand in the sheet that breaks the rules (otherwise that key could never be saved again, not even back to the original).
 */
export function textBase(key: string, base: unknown): Checked {
  if (!editableText(key) || !base || typeof base !== "object") return { ok: false, error: "invalid_data" };
  const b = base as Record<string, unknown>;
  // Spanish is always there; a translation the form doesn't know (absent) is left out, like in its values (zodOf).
  const columns = LOCALES.map(textColumn).filter((c) => c === textColumn("es") || b[c] !== undefined);
  if (columns.some((c) => typeof b[c] !== "string")) return { ok: false, error: "invalid_data" };
  return { ok: true, data: Object.fromEntries(columns.map((c) => [c, b[c] as string])) };
}

/** Can the site show this text for that key and locale? The same rules as the panel. */
const usable = (key: TextKey, l: Locale, text: string) => textRuleError(text, dictionaries[l][key], textMax(editableText(key) ?? {})) === null;

/** The Textos rows as overrides for `localize`/`translator`. Only editable keys; empty cells fall back to the code. */
export function textOverrides(rows: TextRow[]): TextOverrides {
  const out: TextOverrides = {};
  for (const row of rows) {
    if (!isEditableKey(row.key)) {
      log({ event: "texts_unknown_key", key: row.key });
      continue;
    }
    for (const l of LOCALES) {
      const text = (row[l] ?? "").trim();
      if (!text) continue;
      if (!usable(row.key, l, text)) {
        log({ event: "texts_invalid_text", key: row.key, locale: l });
        continue;
      }
      (out[l] ??= {})[row.key] = text;
    }
  }
  return out;
}
