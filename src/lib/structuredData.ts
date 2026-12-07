// Datos estructurados (schema.org, JSON-LD): Restaurant con su carta (hasMenu).
// Todo sale de los mismos datos que se ven en la página: carta de la planilla y Config.
import { texto } from "@/content/dictionaries";
import { site } from "@/content/site";
import type { DatosSitio } from "./site-data";
import { RUTA, type Idioma } from "./i18n";
import { SITE_URL } from "./site-url";

export function structuredData(idioma: Idioma, datos: DatosSitio) {
  const { config } = datos;
  const url = `${SITE_URL}${RUTA[idioma] === "/" ? "/" : RUTA[idioma]}`;
  const id = `${SITE_URL}/#restaurante`;
  const restaurante: Record<string, unknown> = {
    "@type": "Restaurant",
    "@id": id,
    name: site.nombre,
    alternateName: site.nombreLargo,
    description: texto(idioma, "meta.description"),
    url,
    image: [`${SITE_URL}/og.jpg`],
    servesCuisine: [texto(idioma, "meta.cuisine"), "Argentina"],
    priceRange: "$$",
    acceptsReservations: true,
    foundingDate: String(site.desde),
    address: {
      "@type": "PostalAddress",
      streetAddress: site.direccion.calle,
      addressLocality: site.direccion.localidad,
      addressRegion: site.direccion.provincia,
      postalCode: site.direccion.codigoPostal,
      addressCountry: site.direccion.pais,
    },
    geo: { "@type": "GeoCoordinates", latitude: site.coordenadas.lat, longitude: site.coordenadas.lng },
    // Sin openingHoursSpecification hasta tener el horario real de El Muro: los horarios de llegada de la
    // hoja Horarios son solo de la cena y harían figurar el local cerrado de día (foodtruck y almuerzo).
    ...(config.whatsapp ? { telephone: `+${config.whatsapp}` } : {}),
    ...(config.mail_restaurante ? { email: config.mail_restaurante } : {}),
    ...(config.instagram ? { sameAs: [config.instagram] } : {}),
  };
  if (datos.carta?.length) {
    restaurante.hasMenu = {
      "@type": "Menu",
      name: texto(idioma, "c.t").replace(/\*/g, ""),
      inLanguage: idioma,
      url: `${url}#carta`,
      hasMenuSection: datos.carta.map((s) => ({
        "@type": "MenuSection",
        name: s.nombre,
        hasMenuItem: s.platos.map((p) => ({
          "@type": "MenuItem",
          name: p.nombre,
          ...(p.bajada ? { description: p.bajada } : {}),
          ...(p.veggie ? { suitableForDiet: "https://schema.org/VegetarianDiet" } : {}),
          offers: { "@type": "Offer", price: p.precio, priceCurrency: "ARS" },
        })),
      })),
    };
  }
  return {
    "@context": "https://schema.org",
    "@graph": [
      restaurante,
      { "@type": "WebSite", "@id": `${SITE_URL}/#sitio`, url: `${SITE_URL}/`, name: site.nombreLargo, inLanguage: ["es", "en", "fr"], publisher: { "@id": id } },
      { "@type": "WebPage", "@id": `${url}#pagina`, url, name: texto(idioma, "meta.title"), inLanguage: idioma, isPartOf: { "@id": `${SITE_URL}/#sitio` }, about: { "@id": id } },
    ],
  };
}
