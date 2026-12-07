import type { Metadata, Viewport } from "next";
import { localize } from "@/content/dictionaries";
import { site } from "@/content/site";
import { LOCALES, OG_LOCALE, HOME_PATH, type Locale } from "./i18n";
import { SITE_URL } from "./site-url";

/** Alternativas por idioma (hreflang) para la portada. */
export function localeAlternates(): Record<string, string> {
  return { ...Object.fromEntries(LOCALES.map((i) => [i, HOME_PATH[i]])), "x-default": HOME_PATH.es };
}

// Metadatos por idioma: título y descripción para "restaurante El Chaltén", canonical + hreflang
// (es, en, fr, x-default), Open Graph / X y permiso para mostrar imágenes grandes.
export function buildMetadata(locale: Locale): Metadata {
  const t = (k: Parameters<typeof localize>[1]) => localize(locale, k);
  return {
    metadataBase: new URL(SITE_URL),
    title: t("meta.title"),
    description: t("meta.description"),
    applicationName: site.name,
    category: locale === "fr" ? "Restaurant" : locale === "en" ? "Restaurant" : "Restaurante",
    alternates: { canonical: HOME_PATH[locale], languages: localeAlternates() },
    robots: {
      index: true,
      follow: true,
      googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 },
    },
    openGraph: {
      title: t("meta.title"),
      description: t("meta.description"),
      url: HOME_PATH[locale],
      siteName: site.longName,
      locale: OG_LOCALE[locale],
      alternateLocale: LOCALES.filter((i) => i !== locale).map((i) => OG_LOCALE[i]),
      type: "website",
      images: [{ url: "/og.jpg", width: 1200, height: 630, alt: t("meta.ogAlt"), type: "image/jpeg" }],
    },
    twitter: { card: "summary_large_image", title: t("meta.title"), description: t("meta.description"), images: ["/og.jpg"] },
    icons: { icon: [{ url: "/favicon.svg", type: "image/svg+xml" }] },
    formatDetection: { telephone: false, address: false, email: false },
    ...(process.env.NEXT_PUBLIC_GSC_VERIFICATION ? { verification: { google: process.env.NEXT_PUBLIC_GSC_VERIFICATION } } : {}),
  };
}

export function notFoundMetadata(locale: Locale): Metadata {
  return { title: `${localize(locale, "nf.title").replace(/\*/g, "")} · ${site.name}`, robots: { index: false, follow: true } };
}

export const viewport: Viewport = {
  themeColor: "#2E1E15",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

/** Página de la reserva: con datos de una persona, nunca se indexa ni se sigue. */
export function bookingMetadata(locale: Locale): Metadata {
  return { title: `${localize(locale, "rv.t")} · ${site.name}`, robots: { index: false, follow: false }, referrer: "no-referrer" };
}
