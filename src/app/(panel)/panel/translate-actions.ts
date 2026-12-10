"use server";
// "Traducir lo que falta" (AD-21, part 3), shared by the Carta (sections and dishes) and Textos forms. It checks the
// session, the panel allowlist and `carta_emails` (the same permission as editing them) first, then the input, before
// calling the translator; it sends it only the form's Spanish texts and returns the empty fields of the languages the
// form shows that the site has on, filled in. It writes nothing: the form keeps them until the person taps Guardar.
// The pages that use it (Carta, Textos) export `maxDuration`: a slow answer (30 s, one retry) isn't cut by the platform.
import { editableText } from "@/content/editable-texts";
import { localizedTextSchema, zodOf, type EntitySchema, type Values } from "@/features/content/schema";
import { SCHEMAS } from "@/features/menu/editor";
import { codeTexts } from "@/features/texts/service";
import { textMax, textRuleError, textSchema } from "@/features/texts/schema";
import { translateMissing, type TranslateError, type TranslationCheck } from "@/features/translate/service";
import { getTranslator } from "@/lib/container";
import { loadEnabledLocales } from "@/lib/locales";
import { actionSession, canEditMenu } from "@/lib/panel/session";

export type TranslateActionError = TranslateError | "invalid_data" | "session_expired" | "no_access" | "service_unavailable" | "translate_unavailable";
export type TranslateResponse = { ok: true; data: { values: Values; skipped: string[] } } | { ok: false; error: TranslateActionError };

/** `section`, `dish` or `text:<key>` (an editable site text). */
export type TranslateKind = "section" | "dish" | `text:${string}`;

type Target = { schema: EntitySchema; check?: TranslationCheck };

function targetOf(kind: unknown): Target | null {
  if (kind === "section" || kind === "dish") return { schema: SCHEMAS[kind] };
  if (typeof kind !== "string" || !kind.startsWith("text:")) return null;
  const t = editableText(kind.slice("text:".length));
  if (!t) return null;
  // The same rules the site applies to a Textos cell: the code text's placeholders and italics, the place's length.
  const code = codeTexts(t.key) as Record<string, string>;
  return { schema: textSchema(t), check: (column, text) => textRuleError(text, code[column] ?? "", textMax(t)) };
}

/**
 * Only the form's localized texts reach the translator (every other column is dropped here), checked and cleaned as a
 * save would (zodOf: no control characters, the field's `max`), none required.
 */
function formTexts(schema: EntitySchema, values: unknown): Values | null {
  const v = zodOf(localizedTextSchema(schema)).safeParse(values);
  return v.success ? (v.data as Values) : null;
}

/**
 * `locales`: the languages whose tabs the form shows (all the enabled ones if absent). Only those that the site also has on (Config, read here) are
 * filled in: a language toggled elsewhere since the page loaded is never translated into a hidden column.
 */
export async function translateAction(kind: TranslateKind, values: Values, locales?: readonly string[]): Promise<TranslateResponse> {
  const s = await actionSession();
  if (s.status === "no_session" || s.status === "no_access") return { ok: false, error: "session_expired" };
  if (s.status === "config_down") return { ok: false, error: "service_unavailable" };
  const access = await canEditMenu(s.email);
  // Config down: error band, never "no access" (AD-8).
  if (access === "config_down") return { ok: false, error: "service_unavailable" };
  if (access === "no") return { ok: false, error: "no_access" };
  const target = targetOf(kind);
  if (!target) return { ok: false, error: "invalid_data" };
  const texts = formTexts(target.schema, values);
  if (!texts) return { ok: false, error: "invalid_data" };
  const translator = await getTranslator().catch(() => null);
  if (!translator) return { ok: false, error: "translate_unavailable" };
  // Only the languages the site shows (AD-9) and the form has as tabs: a switched-off or hidden one is never filled in.
  // Without a list (an older form), every enabled language.
  const enabled = await loadEnabledLocales();
  const targets = Array.isArray(locales) ? enabled.filter((l) => l === "es" || locales.includes(l)) : enabled;
  return translateMissing(target.schema, texts, translator, target.check, targets);
}
