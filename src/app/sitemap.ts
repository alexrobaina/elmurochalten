import type { MetadataRoute } from "next";
import { HOME_PATH } from "@/lib/i18n";
import { loadEnabledLocales } from "@/lib/locales";
import { localeAlternates } from "@/lib/metadata";
import { SITE_URL } from "@/lib/site-url";

// The home page in its enabled languages (Config `idiomas`, AD-9), linked to each other (hreflang). A switched-off
// language isn't listed: its home answers 404.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const locales = await loadEnabledLocales();
  const languages = Object.fromEntries(Object.entries(localeAlternates(locales)).map(([k, v]) => [k, `${SITE_URL}${v === "/" ? "/" : v}`]));
  return locales.map((i) => ({
    url: `${SITE_URL}${HOME_PATH[i] === "/" ? "/" : HOME_PATH[i]}`,
    changeFrequency: "weekly",
    priority: i === "es" ? 1 : 0.9,
    alternates: { languages },
    images: [`${SITE_URL}/og.jpg`],
  }));
}
