import type { MetadataRoute } from "next";
import { HOME_PATH, menuPath } from "@/lib/i18n";
import { loadEnabledLocales } from "@/lib/locales";
import { localeAlternates, menuAlternates } from "@/lib/metadata";
import { SITE_URL } from "@/lib/site-url";

// The home page and the menu page (/carta…) in its enabled languages (Config `idiomas`, AD-9), linked to each other (hreflang). A switched-off
// language isn't listed: its home answers 404.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const locales = await loadEnabledLocales();
  const absolute = (alternates: Record<string, string>) => Object.fromEntries(Object.entries(alternates).map(([k, v]) => [k, `${SITE_URL}${v}`]));
  const languages = absolute(localeAlternates(locales));
  const menuLanguages = absolute(menuAlternates(locales));
  return [
    ...locales.map((i) => ({
      url: `${SITE_URL}${HOME_PATH[i]}`,
      changeFrequency: "weekly" as const,
      priority: i === "es" ? 1 : 0.9,
      alternates: { languages },
      images: [`${SITE_URL}/og.jpg`],
    })),
    ...locales.map((i) => ({
      url: `${SITE_URL}${menuPath(i)}`,
      changeFrequency: "weekly" as const,
      priority: i === "es" ? 0.8 : 0.7,
      alternates: { languages: menuLanguages },
    })),
  ];
}
