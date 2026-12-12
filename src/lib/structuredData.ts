// Structured data (schema.org, JSON-LD): Restaurant with its menu (hasMenu).
// Everything comes from the same data shown on the page: the spreadsheet menu and Config. Only the enabled languages
// (AD-9) are listed.
import { localize } from "@/content/dictionaries";
import { site } from "@/content/site";
import type { SiteData } from "./site-data";
import { menuPath, HOME_PATH, LANG_TAG, type Locale } from "./i18n";
import { SITE_URL } from "./site-url";

export function structuredData(locale: Locale, data: SiteData) {
  const { config } = data;
  const url = `${SITE_URL}${HOME_PATH[locale] === "/" ? "/" : HOME_PATH[locale]}`;
  const id = `${SITE_URL}/#restaurante`;
  const restaurant: Record<string, unknown> = {
    "@type": "Restaurant",
    "@id": id,
    name: site.name,
    alternateName: site.longName,
    description: localize(locale, "meta.description"),
    url,
    image: [`${SITE_URL}/og.jpg`],
    servesCuisine: [localize(locale, "meta.cuisine"), "Argentina"],
    priceRange: "$$",
    acceptsReservations: true,
    foundingDate: String(site.openedIn),
    address: {
      "@type": "PostalAddress",
      streetAddress: site.address.street,
      addressLocality: site.address.locality,
      addressRegion: site.address.province,
      postalCode: site.address.postalCode,
      addressCountry: site.address.country,
    },
    geo: { "@type": "GeoCoordinates", latitude: site.coordinates.lat, longitude: site.coordinates.lng },
    // No openingHoursSpecification until El Muro's real hours are known: the arrival times in the
    // Horarios tab are dinner-only and would list the place as closed during the day (food truck and lunch).
    ...(config.whatsapp ? { telephone: `+${config.whatsapp}` } : {}),
    ...(config.mail_restaurante ? { email: config.mail_restaurante } : {}),
    ...(config.instagram ? { sameAs: [config.instagram] } : {}),
  };
  if (data.menu?.length) {
    restaurant.hasMenu = {
      "@type": "Menu",
      // The menu title can be edited from the panel (AD-21): the same one the page shows.
      name: localize(locale, "c.t", undefined, data.texts).replace(/\*/g, ""),
      inLanguage: LANG_TAG[locale],
      // The menu has its own page (12/12/2026): the home only invites to it.
      url: `${SITE_URL}${menuPath(locale)}`,
      hasMenuSection: data.menu.map((s) => ({
        "@type": "MenuSection",
        name: s.name,
        hasMenuItem: s.dishes.map((p) => ({
          "@type": "MenuItem",
          name: p.name,
          ...(p.subtitle ? { description: p.subtitle } : {}),
          ...(p.veggie ? { suitableForDiet: "https://schema.org/VegetarianDiet" } : {}),
          offers: { "@type": "Offer", price: p.price, priceCurrency: "ARS" },
        })),
      })),
    };
  }
  return {
    "@context": "https://schema.org",
    "@graph": [
      restaurant,
      { "@type": "WebSite", "@id": `${SITE_URL}/#sitio`, url: `${SITE_URL}/`, name: site.longName, inLanguage: data.locales.map((l) => LANG_TAG[l]), publisher: { "@id": id } },
      { "@type": "WebPage", "@id": `${url}#pagina`, url, name: localize(locale, "meta.title"), inLanguage: LANG_TAG[locale], isPartOf: { "@id": `${SITE_URL}/#sitio` }, about: { "@id": id } },
    ],
  };
}
