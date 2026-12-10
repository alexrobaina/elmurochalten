// The site's languages in panel words (Spanish, AD-8). Nothing server-side: client components use it.
import { NATIVE_NAME, type Locale } from "@/lib/i18n";

/** "inglés", for sentences ("Revisá el texto en inglés y alemán"). */
export const LOCALE_NAME: Record<Locale, string> = {
  es: "español",
  en: "inglés",
  fr: "francés",
  de: "alemán",
  pt: "portugués",
  zh: "chino",
  ru: "ruso",
  he: "hebreo",
};
/** "EN", for tabs and short marks ("falta EN y DE"). */
export const LOCALE_TAG: Record<Locale, string> = { es: "ES", en: "EN", fr: "FR", de: "DE", pt: "PT", zh: "ZH", ru: "RU", he: "HE" };
/** Each language in its own words ("English", "Deutsch"): the booking's language picker and "Idiomas de la web". */
export const LOCALE_OPTION: Record<Locale, string> = NATIVE_NAME;

/** "a", "a y b", "a, b y c". */
export const andList = (items: string[]) => (items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} y ${items[items.length - 1]}`);
