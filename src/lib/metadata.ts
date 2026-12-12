import type { Metadata, Viewport } from "next";
import { localize } from "@/content/dictionaries";
import { site } from "@/content/site";
import { DEFAULT_ENABLED, HOME_PATH, LANG_TAG, menuPath, OG_LOCALE, type Locale } from "./i18n";
import { SITE_URL } from "./site-url";

/** Per-locale alternates (hreflang) for the home page: only the enabled languages (AD-9), by BCP 47 tag (pt-BR, zh-Hans). */
export function localeAlternates(locales: readonly Locale[] = DEFAULT_ENABLED): Record<string, string> {
  return { ...Object.fromEntries(locales.map((i) => [LANG_TAG[i], HOME_PATH[i]])), "x-default": HOME_PATH.es };
}

const CATEGORY: Record<Locale, string> = {
  es: "Restaurante",
  en: "Restaurant",
  fr: "Restaurant",
  de: "Restaurant",
  pt: "Restaurante",
  zh: "餐厅",
  ru: "Ресторан",
  he: "מסעדה",
};

// Per-locale metadata: title and description for "restaurante El Chaltén", canonical + hreflang
// (the enabled languages and x-default), Open Graph / X and permission to show large images.
// `locales`: the site's enabled languages (Config `idiomas`, AD-9).
export function buildMetadata(locale: Locale, locales: readonly Locale[] = DEFAULT_ENABLED): Metadata {
  const t = (k: Parameters<typeof localize>[1]) => localize(locale, k);
  return {
    metadataBase: new URL(SITE_URL),
    title: t("meta.title"),
    description: t("meta.description"),
    applicationName: site.name,
    category: CATEGORY[locale],
    alternates: { canonical: HOME_PATH[locale], languages: localeAlternates(locales) },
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
      alternateLocale: locales.filter((i) => i !== locale).map((i) => OG_LOCALE[i]),
      type: "website",
      images: [{ url: "/og.jpg", width: 1200, height: 630, alt: t("meta.ogAlt"), type: "image/jpeg" }],
    },
    twitter: { card: "summary_large_image", title: t("meta.title"), description: t("meta.description"), images: ["/og.jpg"] },
    icons: { icon: [{ url: "/favicon.svg", type: "image/svg+xml" }] },
    formatDetection: { telephone: false, address: false, email: false },
    ...(process.env.NEXT_PUBLIC_GSC_VERIFICATION ? { verification: { google: process.env.NEXT_PUBLIC_GSC_VERIFICATION } } : {}),
  };
}

/** Per-locale alternates (hreflang) for the menu page, like localeAlternates. */
export function menuAlternates(locales: readonly Locale[] = DEFAULT_ENABLED): Record<string, string> {
  return { ...Object.fromEntries(locales.map((i) => [LANG_TAG[i], menuPath(i)])), "x-default": menuPath("es") };
}

/** The menu page (/carta…): the home's metadata with its own title, description, canonical and hreflang. */
export function menuMetadata(locale: Locale, locales: readonly Locale[] = DEFAULT_ENABLED): Metadata {
  const base = buildMetadata(locale, locales);
  const title = localize(locale, "meta.menuTitle");
  const description = localize(locale, "meta.menuDescription");
  const on = locales.includes(locale);
  return {
    ...base,
    title,
    description,
    alternates: on ? { canonical: menuPath(locale), languages: menuAlternates(locales) } : {},
    openGraph: { ...base.openGraph, title, description, url: menuPath(locale), ...(on ? {} : { alternateLocale: [] }) },
    twitter: { ...base.twitter, title, description },
  };
}

/** A not-found page: not indexed, and without the layout's canonical and hreflang (they belong to the home). */
export function notFoundMetadata(locale: Locale): Metadata {
  return { title: `${localize(locale, "nf.title").replace(/\*/g, "")} · ${site.name}`, robots: { index: false, follow: true }, alternates: {} };
}

export const viewport: Viewport = {
  themeColor: "#2E1E15",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

/** Booking page: it has personal data, so it's never indexed or followed. */
export function bookingMetadata(locale: Locale): Metadata {
  return { title: `${localize(locale, "rv.t")} · ${site.name}`, robots: { index: false, follow: false }, referrer: "no-referrer" };
}
