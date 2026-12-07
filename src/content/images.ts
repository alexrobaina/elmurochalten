// Manifiesto de fotos (AD-11). Cada foto del sitio está acá, con su origen:
// - "el-muro": de El Muro (o de la sesión real).
// - "lenga": de Lenga Studio.
// - "referencia": stock (Unsplash) solo hasta la sesión real. Llevan la marca "Foto de referencia"
//   y el build de producción falla si queda alguna (scripts/guarda-borradores.mjs).
// La clave es el nombre del archivo en fotos/ (sin extensión). `Carta.foto` en la planilla es una de estas claves.
import generadas from "./images.generated.json";
import type { Idioma } from "@/lib/i18n";
import { SITE_URL } from "@/lib/sitio";

export type Origen = "el-muro" | "lenga" | "referencia";

export type Imagen = {
  origen: Origen;
  alt: Record<Idioma, string>;
  credito?: string;
};

export const imagenes = {
  salon: {
    origen: "el-muro",
    alt: {
      es: "El salón de El Muro: mesas de madera tallada, ventanales y la montaña de fondo",
      en: "El Muro's dining room: carved wooden tables, big windows and the mountains behind",
      fr: "La salle d’El Muro : tables en bois sculpté, baies vitrées et la montagne au fond",
    },
  },
  // Frente de El Muro al anochecer, con las guirnaldas encendidas (sesión de Lenga Studio, 26/11/2026). Portada.
  fachada: {
    origen: "el-muro",
    alt: {
      es: "El frente de El Muro al anochecer: la casa de madera con las luces encendidas, el cartel tallado y los cerros detrás",
      en: "El Muro's front at dusk: the wooden house with its lights on, the carved sign and the hills behind",
      fr: "La façade d’El Muro à la tombée du jour : la maison en bois éclairée, l’enseigne sculptée et les collines derrière",
    },
  },
  // El asador del patio con el cordero en la cruz (sesión del 5/12/2026). Foto de "La casa".
  "asador-patio": {
    origen: "el-muro",
    alt: {
      es: "Cordero en la cruz sobre las brasas en el patio de El Muro; al lado, el asador mira el fuego y detrás asoma el cerro",
      en: "Lamb on the cross over the embers in El Muro's yard; beside it, the cook watches the fire with the mountain behind",
      fr: "Agneau à la croix sur les braises dans la cour d’El Muro ; à côté, l’asador surveille le feu, la montagne derrière",
    },
  },
  "torre-atardecer": {
    origen: "lenga",
    credito: "Lenga Studio · El Chaltén",
    alt: {
      es: "Atardecer sobre el cordón del Cerro Torre",
      en: "Sunset over the Cerro Torre range",
      fr: "Coucher de soleil sur le massif du Cerro Torre",
    },
  },
  "torre-bn": {
    origen: "lenga",
    credito: "Lenga Studio · Cerro Torre",
    alt: {
      es: "Agujas del Cerro Torre entre nubes, en blanco y negro",
      en: "Cerro Torre spires among clouds, in black and white",
      fr: "Les aiguilles du Cerro Torre dans les nuages, en noir et blanc",
    },
  },
  "fuego-nieve": {
    origen: "referencia",
    alt: { es: "Fuego encendido en la nieve", en: "A fire burning in the snow", fr: "Un feu allumé dans la neige" },
  },
  empanadas: {
    origen: "referencia",
    alt: { es: "Empanadas doradas en un plato", en: "Golden empanadas on a plate", fr: "Empanadas dorées dans une assiette" },
  },
  // Platos de El Muro (sesión del 5/12/2026): Un día y miniaturas de la carta.
  goulash: {
    origen: "el-muro",
    alt: {
      es: "Goulash de El Muro con spätzle, una copa de vino tinto y una botella de El Chivo",
      en: "El Muro's goulash with spätzle, a glass of red wine and a bottle of El Chivo",
      fr: "Le goulasch d’El Muro aux spätzle, un verre de vin rouge et une bouteille d’El Chivo",
    },
  },
  lasagna: {
    origen: "el-muro",
    alt: {
      es: "Lasagna gratinada en su fuente, recién salida del horno",
      en: "Baked lasagna in its dish, fresh from the oven",
      fr: "Lasagnes gratinées dans leur plat, tout juste sorties du four",
    },
  },
  locro: {
    origen: "el-muro",
    alt: {
      es: "Locro en cazuela de barro, con maíz, porotos y pimentón",
      en: "Locro in a clay bowl, with corn, beans and paprika",
      fr: "Locro dans un bol en terre, au maïs, aux haricots et au paprika",
    },
  },
  lomo: {
    origen: "referencia",
    alt: {
      es: "Lomo con espárragos y una copa de vino",
      en: "Tenderloin with asparagus and a glass of wine",
      fr: "Filet aux asperges et un verre de vin",
    },
  },
  "cordero-asador": {
    origen: "el-muro",
    alt: {
      es: "Cordero patagónico en la cruz, sobre las brasas del asador en el patio de El Muro, con el cerro detrás",
      en: "Patagonian lamb on the cross over the embers in El Muro's yard, with the mountain behind",
      fr: "Agneau de Patagonie à la croix sur les braises, dans la cour d’El Muro, la montagne derrière",
    },
  },
  "sopa-pan": {
    origen: "referencia",
    alt: { es: "Sopa con pan", en: "Soup with bread", fr: "Soupe et pain" },
  },
  "sopa-calabaza": {
    origen: "referencia",
    alt: { es: "Sopa de calabaza", en: "Pumpkin soup", fr: "Soupe de potiron" },
  },
  "guiso-oscuro": {
    origen: "referencia",
    alt: { es: "Guiso en una olla", en: "Stew in a pot", fr: "Ragoût dans une cocotte" },
  },
  parrilla: {
    origen: "referencia",
    alt: { es: "Carnes a la parrilla", en: "Meat on the grill", fr: "Viandes au gril" },
  },
  corte: {
    origen: "referencia",
    alt: { es: "Corte de carne a la parrilla", en: "Grilled cut of beef", fr: "Pièce de bœuf grillée" },
  },
  bife: {
    origen: "el-muro",
    alt: {
      es: "Bife de chorizo con papas al horno, salsa criolla y una copa de vino tinto",
      en: "Sirloin steak with roast potatoes, salsa criolla and a glass of red wine",
      fr: "Faux-filet, pommes de terre au four, salsa criolla et un verre de vin rouge",
    },
  },
  pescado: {
    origen: "referencia",
    alt: { es: "Pescado con verduras", en: "Fish with vegetables", fr: "Poisson aux légumes" },
  },
  lentejas: {
    origen: "referencia",
    alt: { es: "Guiso de lentejas", en: "Lentil stew", fr: "Ragoût de lentilles" },
  },
  "tarta-manzana": {
    origen: "referencia",
    alt: { es: "Tarta de manzana", en: "Apple pie", fr: "Tarte aux pommes" },
  },
  chocolate: {
    origen: "referencia",
    alt: { es: "Postre de chocolate", en: "Chocolate dessert", fr: "Dessert au chocolat" },
  },
  flan: {
    origen: "referencia",
    alt: { es: "Flan con dulce de leche", en: "Flan with dulce de leche", fr: "Flan au dulce de leche" },
  },
} as const satisfies Record<string, Imagen>;

export type ClaveImagen = keyof typeof imagenes;

export type Variantes = { width: number; height: number; widths: number[]; blur: string };
const variantes = generadas as Record<string, Variantes>;

export function esClaveImagen(clave: unknown): clave is ClaveImagen {
  return typeof clave === "string" && Object.hasOwn(imagenes, clave);
}

export function imagen(clave: ClaveImagen): Imagen & { clave: ClaveImagen; variantes?: Variantes } {
  return { clave, ...imagenes[clave], variantes: variantes[clave] };
}

/** URL de una variante generada por scripts/optimize-images.mjs. */
export function urlImagen(clave: ClaveImagen, ancho: number, formato: "avif" | "webp" = "webp") {
  return `/img/${clave}-${ancho}.${formato}`;
}

/** Variante por defecto: la primera de 800 px o más, o la más ancha si el original es más chico. */
export function urlPorDefecto(clave: ClaveImagen, formato: "avif" | "webp" = "webp"): string {
  const anchos = variantes[clave]?.widths ?? [];
  if (!anchos.length) return "";
  return urlImagen(clave, anchos.find((w) => w >= 800) ?? anchos[anchos.length - 1], formato);
}

/** JPEG de 600 px con URL absoluta, para los mails (AD-6). undefined si la clave no está en el manifiesto. */
export function urlFotoMail(clave: string): string | undefined {
  if (!esClaveImagen(clave) || !variantes[clave]) return undefined;
  return `${SITE_URL}/img/${clave}-600.jpg`;
}

/** Foto de una mesa para el widget, el ticket y la página de la reserva (de 800 px, WebP). */
export function urlFotoMesa(clave: string | undefined): string | undefined {
  if (!clave || !esClaveImagen(clave)) return undefined;
  return urlPorDefecto(clave) || undefined;
}

export function hayReferencias(claves: Iterable<ClaveImagen>): boolean {
  for (const c of claves) if (imagenes[c].origen === "referencia") return true;
  return false;
}
