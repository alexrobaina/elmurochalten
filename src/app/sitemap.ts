import type { MetadataRoute } from "next";
import { IDIOMAS, RUTA } from "@/lib/i18n";
import { alternativas } from "@/lib/metadata";
import { SITE_URL } from "@/lib/site-url";

// La portada en sus tres idiomas, enlazadas entre sí (hreflang).
export default function sitemap(): MetadataRoute.Sitemap {
  const languages = Object.fromEntries(Object.entries(alternativas()).map(([k, v]) => [k, `${SITE_URL}${v === "/" ? "/" : v}`]));
  return IDIOMAS.map((i) => ({
    url: `${SITE_URL}${RUTA[i] === "/" ? "/" : RUTA[i]}`,
    changeFrequency: "weekly",
    priority: i === "es" ? 1 : 0.9,
    alternates: { languages },
    images: [`${SITE_URL}/og.jpg`],
  }));
}
