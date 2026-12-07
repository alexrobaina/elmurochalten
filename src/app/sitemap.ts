import type { MetadataRoute } from "next";
import { LOCALES, HOME_PATH } from "@/lib/i18n";
import { localeAlternates } from "@/lib/metadata";
import { SITE_URL } from "@/lib/site-url";

// The home page in its three locales, linked to each other (hreflang).
export default function sitemap(): MetadataRoute.Sitemap {
  const languages = Object.fromEntries(Object.entries(localeAlternates()).map(([k, v]) => [k, `${SITE_URL}${v === "/" ? "/" : v}`]));
  return LOCALES.map((i) => ({
    url: `${SITE_URL}${HOME_PATH[i] === "/" ? "/" : HOME_PATH[i]}`,
    changeFrequency: "weekly",
    priority: i === "es" ? 1 : 0.9,
    alternates: { languages },
    images: [`${SITE_URL}/og.jpg`],
  }));
}
