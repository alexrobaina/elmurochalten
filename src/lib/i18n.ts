// Idiomas del sitio (AD-9): `/` español, `/en` inglés, `/fr` francés.
export const LOCALES = ["es", "en", "fr"] as const;
export type Locale = (typeof LOCALES)[number];

export const HOME_PATH: Record<Locale, string> = { es: "/", en: "/en", fr: "/fr" };
export const INTL_LOCALE: Record<Locale, string> = { es: "es-AR", en: "en-GB", fr: "fr-FR" };
export const OG_LOCALE: Record<Locale, string> = { es: "es_AR", en: "en_GB", fr: "fr_FR" };

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** Textos de la planilla: columnas _es, _en, _fr. Si falta una traducción se muestra la de español. */
export type LocalizedText = { es: string; en?: string; fr?: string };

export function translate(texts: LocalizedText, locale: Locale): string {
  const value = texts[locale]?.trim();
  return value ? value : texts.es;
}
