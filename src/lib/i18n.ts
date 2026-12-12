// Site locales (AD-9): 8 built into the code, each on its own route. Spanish (`/`) is the base and is always on; the
// owner switches the others on and off from the panel (Ajustes → Datos del local → "Idiomas de la web", Config key
// `idiomas`). Adding a locale is code work: dictionary, route group, columns and this file.
export const LOCALES = ["es", "en", "fr", "de", "pt", "zh", "ru", "he"] as const;
export type Locale = (typeof LOCALES)[number];
export type OtherLocale = Exclude<Locale, "es">;

/** The locales the site shows while Config has no `idiomas` (the site as it was before the switch). */
export const DEFAULT_ENABLED: readonly Locale[] = ["es", "en", "fr"];

export const HOME_PATH: Record<Locale, string> = { es: "/", en: "/en", fr: "/fr", de: "/de", pt: "/pt", zh: "/zh", ru: "/ru", he: "/he" };
/** Prefix of the locale's routes (`/de/reserva/…`). */
export const PATH_PREFIX: Record<Locale, string> = { es: "", en: "/en", fr: "/fr", de: "/de", pt: "/pt", zh: "/zh", ru: "/ru", he: "/he" };
/** The menu page of a locale (`/carta`, `/en/carta`…): the home's "Ver la carta" and the printed QR (Spanish) lead here. */
export const menuPath = (l: Locale) => `${PATH_PREFIX[l]}/carta`;
/** BCP 47 tag for `<html lang>` and hreflang: Brazilian Portuguese and Simplified Chinese say so. */
export const LANG_TAG: Record<Locale, string> = { es: "es", en: "en", fr: "fr", de: "de", pt: "pt-BR", zh: "zh-Hans", ru: "ru", he: "he" };
/** Tag for Intl (dates, lists, language names). */
export const INTL_LOCALE: Record<Locale, string> = { es: "es-AR", en: "en-GB", fr: "fr-FR", de: "de-DE", pt: "pt-BR", zh: "zh-CN", ru: "ru-RU", he: "he-IL" };
export const OG_LOCALE: Record<Locale, string> = { es: "es_AR", en: "en_GB", fr: "fr_FR", de: "de_DE", pt: "pt_BR", zh: "zh_CN", ru: "ru_RU", he: "he_IL" };
export const DIR: Record<Locale, "ltr" | "rtl"> = { es: "ltr", en: "ltr", fr: "ltr", de: "ltr", pt: "ltr", zh: "ltr", ru: "ltr", he: "rtl" };
/** Each language's own name: the language switcher and the panel's "Idiomas de la web". */
export const NATIVE_NAME: Record<Locale, string> = {
  es: "Español",
  en: "English",
  fr: "Français",
  de: "Deutsch",
  pt: "Português",
  zh: "中文",
  ru: "Русский",
  he: "עברית",
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/**
 * The `idiomas` Config value as a list of locales, in LOCALES order, Spanish always first. Case and spaces don't matter;
 * unknown values are ignored and returned in `unknown` (the caller logs them). Empty → DEFAULT_ENABLED.
 */
export function parseLocaleList(raw: string): { locales: Locale[]; unknown: string[] } {
  const parts = raw
    .split(/[\s,;]+/)
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  if (!parts.length) return { locales: [...DEFAULT_ENABLED], unknown: [] };
  const unknown = parts.filter((p) => !isLocale(p));
  return { locales: LOCALES.filter((l) => l === "es" || parts.includes(l)), unknown };
}

/** Spreadsheet texts: one `_<locale>` column per locale. If a translation is missing, the Spanish one is shown. */
export type LocalizedText = { es: string } & Partial<Record<OtherLocale, string>>;

export function translate(texts: LocalizedText, locale: Locale): string {
  const value = texts[locale]?.trim();
  return value ? value : texts.es;
}

/** The names of `locales` in `locale`'s language, as a list ("español, inglés y francés"). */
export function languageList(locales: readonly Locale[], locale: Locale): string {
  const names = new Intl.DisplayNames(INTL_LOCALE[locale], { type: "language" });
  return new Intl.ListFormat(INTL_LOCALE[locale], { type: "conjunction" }).format(locales.map((l) => names.of(l) ?? l));
}
