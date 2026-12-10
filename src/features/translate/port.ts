// Automatic translation port (AD-21, part 3): from the Spanish text of a panel form to the site's other languages. The domain
// only knows this interface; the Claude adapter (src/adapters/translate/claude.ts) is the only file that imports the
// Anthropic SDK, and the container (src/lib/container.ts) wires it only when ANTHROPIC_API_KEY is set.
import type { Locale } from "@/lib/i18n";

export type TargetLocale = Exclude<Locale, "es">;

export type TranslationField = {
  /** The field's base column (`nombre`, `descripcion`, `texto`): the answer comes back as `nombre_en`, `nombre_fr`… */
  column: string;
  /** The Spanish text to translate. */
  es: string;
  /** Longest text the field takes, in characters. */
  max: number;
  /** Extra rules for this field, in plain English, for the model ("Keep {n} exactly as written"). */
  rules: string[];
  /** The locales this field is missing: only these are asked for (a written translation is never asked again). */
  targets: TargetLocale[];
};

/** `targets`: every locale some field is missing (the union of the fields' own targets). */
export type TranslationRequest = { fields: TranslationField[]; targets: TargetLocale[] };

/**
 * The translations by target column (`nombre_en`, `descripcion_fr`). A column can be missing: the caller treats it as
 * "not translated". Any failure (network, timeout, a refusal, an answer that doesn't fit the schema): `translate_failed`.
 */
export type TranslationResult = { ok: true; data: Record<string, string> } | { ok: false; error: "translate_failed" };

export interface Translator {
  translate(request: TranslationRequest): Promise<TranslationResult>;
}
