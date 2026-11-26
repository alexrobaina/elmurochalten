// Idiomas del sitio (AD-9): `/` español, `/en` inglés, `/fr` francés.
export const IDIOMAS = ["es", "en", "fr"] as const;
export type Idioma = (typeof IDIOMAS)[number];

export const RUTA: Record<Idioma, string> = { es: "/", en: "/en", fr: "/fr" };
export const LOCALE: Record<Idioma, string> = { es: "es-AR", en: "en-GB", fr: "fr-FR" };
export const OG_LOCALE: Record<Idioma, string> = { es: "es_AR", en: "en_GB", fr: "fr_FR" };

export function esIdioma(valor: unknown): valor is Idioma {
  return typeof valor === "string" && (IDIOMAS as readonly string[]).includes(valor);
}

/** Textos de la planilla: columnas _es, _en, _fr. Si falta una traducción se muestra la de español. */
export type Textos = { es: string; en?: string; fr?: string };

export function traducir(textos: Textos, idioma: Idioma): string {
  const valor = textos[idioma]?.trim();
  return valor ? valor : textos.es;
}
