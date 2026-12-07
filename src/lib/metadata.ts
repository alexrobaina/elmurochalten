import type { Metadata, Viewport } from "next";
import { texto } from "@/content/dictionaries";
import { site } from "@/content/site";
import { IDIOMAS, OG_LOCALE, RUTA, type Idioma } from "./i18n";
import { SITE_URL } from "./site-url";

/** Alternativas por idioma (hreflang) para la portada. */
export function alternativas(): Record<string, string> {
  return { ...Object.fromEntries(IDIOMAS.map((i) => [i, RUTA[i]])), "x-default": RUTA.es };
}

// Metadatos por idioma: título y descripción para "restaurante El Chaltén", canonical + hreflang
// (es, en, fr, x-default), Open Graph / X y permiso para mostrar imágenes grandes.
export function buildMetadata(idioma: Idioma): Metadata {
  const t = (k: Parameters<typeof texto>[1]) => texto(idioma, k);
  return {
    metadataBase: new URL(SITE_URL),
    title: t("meta.title"),
    description: t("meta.description"),
    applicationName: site.nombre,
    category: idioma === "fr" ? "Restaurant" : idioma === "en" ? "Restaurant" : "Restaurante",
    alternates: { canonical: RUTA[idioma], languages: alternativas() },
    robots: {
      index: true,
      follow: true,
      googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 },
    },
    openGraph: {
      title: t("meta.title"),
      description: t("meta.description"),
      url: RUTA[idioma],
      siteName: site.nombreLargo,
      locale: OG_LOCALE[idioma],
      alternateLocale: IDIOMAS.filter((i) => i !== idioma).map((i) => OG_LOCALE[i]),
      type: "website",
      images: [{ url: "/og.jpg", width: 1200, height: 630, alt: t("meta.ogAlt"), type: "image/jpeg" }],
    },
    twitter: { card: "summary_large_image", title: t("meta.title"), description: t("meta.description"), images: ["/og.jpg"] },
    icons: { icon: [{ url: "/favicon.svg", type: "image/svg+xml" }] },
    formatDetection: { telephone: false, address: false, email: false },
    ...(process.env.NEXT_PUBLIC_GSC_VERIFICATION ? { verification: { google: process.env.NEXT_PUBLIC_GSC_VERIFICATION } } : {}),
  };
}

export function metadataNoEncontrada(idioma: Idioma): Metadata {
  return { title: `${texto(idioma, "nf.title").replace(/\*/g, "")} · ${site.nombre}`, robots: { index: false, follow: true } };
}

export const viewport: Viewport = {
  themeColor: "#2E1E15",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

/** Página de la reserva: con datos de una persona, nunca se indexa ni se sigue. */
export function metadataReserva(idioma: Idioma): Metadata {
  return { title: `${texto(idioma, "rv.t")} · ${site.nombre}`, robots: { index: false, follow: false }, referrer: "no-referrer" };
}
