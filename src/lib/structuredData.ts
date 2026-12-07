// Datos estructurados (schema.org, JSON-LD): Restaurant con su carta (hasMenu).
// Todo sale de los mismos datos que se ven en la página: carta de la planilla y Config.
import { localize } from "@/content/dictionaries";
import { site } from "@/content/site";
import type { SiteData } from "./site-data";
import { HOME_PATH, type Locale } from "./i18n";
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
    // Sin openingHoursSpecification hasta tener el horario real de El Muro: los horarios de llegada de la
    // hoja Horarios son solo de la cena y harían figurar el local cerrado de día (foodtruck y almuerzo).
    ...(config.whatsapp ? { telephone: `+${config.whatsapp}` } : {}),
    ...(config.mail_restaurante ? { email: config.mail_restaurante } : {}),
    ...(config.instagram ? { sameAs: [config.instagram] } : {}),
  };
  if (data.menu?.length) {
    restaurant.hasMenu = {
      "@type": "Menu",
      name: localize(locale, "c.t").replace(/\*/g, ""),
      inLanguage: locale,
      url: `${url}#carta`,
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
      { "@type": "WebSite", "@id": `${SITE_URL}/#sitio`, url: `${SITE_URL}/`, name: site.longName, inLanguage: ["es", "en", "fr"], publisher: { "@id": id } },
      { "@type": "WebPage", "@id": `${url}#pagina`, url, name: localize(locale, "meta.title"), inLanguage: locale, isPartOf: { "@id": `${SITE_URL}/#sitio` }, about: { "@id": id } },
    ],
  };
}
