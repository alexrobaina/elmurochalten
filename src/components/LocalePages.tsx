// The pages every locale has (AD-9), shared by the route groups `(es)`, `(en)`/en … `(he)`/he: each group keeps its own
// root layout (its <html lang dir>) and its files only say which locale they are.
import { Suspense } from "react";
import { BookingFrame, BookingPage } from "@/components/BookingPage";
import { NotFoundView } from "@/components/NotFoundView";
import { Root } from "@/components/Root";
import { MenuPage } from "@/components/MenuPage";
import { Site } from "@/components/Site";
import { HOME_PATH, type Locale } from "@/lib/i18n";
import { loadEnabledLocales } from "@/lib/locales";
import { buildMetadata, menuMetadata, notFoundMetadata } from "@/lib/metadata";
import { loadSite } from "@/lib/site-data";

/**
 * The locale's metadata, with hreflang to the enabled languages only. A switched-off locale (its home is a 404) gets
 * neither a canonical nor language alternates.
 */
export const localeMetadata = (locale: Locale) => async () => {
  const locales = await loadEnabledLocales();
  const m = buildMetadata(locale, locales);
  return locales.includes(locale) ? m : { ...m, alternates: {}, openGraph: { ...m.openGraph, alternateLocale: [] } };
};

/** The menu page's metadata: its own title, canonical and hreflang (to the menu pages of the enabled languages). */
export const localeMenuMetadata = (locale: Locale) => async () => menuMetadata(locale, await loadEnabledLocales());

/** /…/no-encontrada's title: in the locale's language, or in Spanish if it's off (like the page). */
export const localeNotFoundMetadata = (locale: Locale) => async () =>
  notFoundMetadata((await loadEnabledLocales()).includes(locale) ? locale : "es");

export function LocaleRoot({ locale, fonts, children }: { locale: Locale; fonts?: string; children: React.ReactNode }) {
  return (
    <Root locale={locale} fonts={fonts}>
      {children}
    </Root>
  );
}

/** The home page. A switched-off language answers 404 (loadSite → notFound()). */
export async function LocaleHome({ locale }: { locale: Locale }) {
  return <Site locale={locale} data={await loadSite(locale)} />;
}

/** The menu page (/carta, /en/carta…). A switched-off language answers 404, like its home. */
export async function LocaleMenu({ locale }: { locale: Locale }) {
  return <MenuPage locale={locale} data={await loadSite(locale)} />;
}

/**
 * The segment's not-found: only reached through notFound(), that is, the home of a switched-off language (unknown
 * routes go through src/proxy.ts to /…/no-encontrada). That language isn't on the site, so the page speaks Spanish.
 */
export function LocaleOff({ locale }: { locale: Locale }) {
  return <NotFoundView locale="es" root={locale} />;
}

/** /…/no-encontrada: the locale's not-found page, served by src/proxy.ts with a 404. In Spanish if the language is off. */
export async function LocaleNotFound({ locale }: { locale: Locale }) {
  const on = (await loadEnabledLocales()).includes(locale);
  return <NotFoundView locale={on ? locale : "es"} root={locale} />;
}

type BookingProps = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * Booking page, reached from the mail link (cancelLink), in the booking's language even if it was switched off since.
 * The id and signature are request data: they are read inside <Suspense> (cacheComponents).
 */
export async function LocaleBooking({ locale, params, searchParams }: BookingProps & { locale: Locale }) {
  // The logo goes home: the locale's, or Spanish while that language is off (its home is a 404).
  const home = (await loadEnabledLocales()).includes(locale) ? HOME_PATH[locale] : HOME_PATH.es;
  return (
    <Suspense fallback={<BookingFrame locale={locale} home={home} />}>
      {Promise.all([params, searchParams]).then(([{ id }, sp]) => (
        <BookingPage locale={locale} id={id} signature={typeof sp.f === "string" ? sp.f : ""} />
      ))}
    </Suspense>
  );
}
