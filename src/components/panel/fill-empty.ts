// "Traducir lo que falta" (AD-21, part 3), on the form's side: which translations to put in, once the answer arrives.
// The person may have kept editing while waiting: a field typed meanwhile stays as typed, and a translation of a Spanish
// text that changed since it was sent is dropped (it would translate the old text). Pure: no React.
import { columnOf, type EntitySchema, type Values } from "@/features/content/schema";
import { LOCALES, type Locale } from "@/lib/i18n";

export type FillResult = {
  values: Values;
  /** The columns actually filled in. */
  applied: string[];
  /** Some translation was dropped because its Spanish changed while waiting. */
  staleSpanish: boolean;
};

const text = (v: Values, c: string) => String(v[c] ?? "").trim();

/**
 * `sent`: the values sent to translate; `current`: the form now; `translated`: the answer by column. Only localized
 * non-Spanish columns of the schema whose field is still empty (blank counts as empty) and whose Spanish is unchanged.
 */
export function fillEmpty(sent: Values, current: Values, translated: Values, schema: EntitySchema): FillResult {
  const values = { ...current };
  const applied: string[] = [];
  let staleSpanish = false;
  for (const f of schema.fields) {
    if (!f.localized) continue;
    const es = columnOf(f, "es");
    for (const l of LOCALES) {
      if (l === "es") continue;
      const c = columnOf(f, l);
      if (!(c in translated)) continue;
      if (text(current, es) !== text(sent, es)) {
        staleSpanish = true;
        continue;
      }
      if (text(current, c) !== "") continue;
      values[c] = translated[c];
      applied.push(c);
    }
  }
  return { values, applied, staleSpanish };
}

/** The locales of some filled-in column, in tab order. */
export function appliedLocales(schema: EntitySchema, applied: string[]): Locale[] {
  return LOCALES.filter((l) => l !== "es" && schema.fields.some((f) => f.localized && applied.includes(columnOf(f, l))));
}
