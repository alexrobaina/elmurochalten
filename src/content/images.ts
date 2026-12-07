// Manifiesto de fotos (AD-11). Cada foto del sitio está acá, con su origen:
// - "el-muro": de El Muro (o de la sesión real).
// - "lenga": de Lenga Studio.
// - "reference": stock (Unsplash) solo hasta la sesión real. Llevan la marca "Foto de referencia"
//   y el build de producción falla si queda alguna (scripts/draft-guard.mjs).
// La clave es el nombre del archivo en fotos/ (sin extensión). `Carta.foto` en la planilla es una de estas claves.
import generated from "./images.generated.json";
import type { Locale } from "@/lib/i18n";
import { SITE_URL } from "@/lib/site-url";

export type PhotoOrigin = "el-muro" | "lenga" | "reference";

export type Image = {
  origin: PhotoOrigin;
  alt: Record<Locale, string>;
  credit?: string;
};

export const images = {
  salon: {
    origin: "el-muro",
    alt: {
      es: "El salón de El Muro: mesas de madera tallada, ventanales y la montaña de fondo",
      en: "El Muro's dining room: carved wooden tables, big windows and the mountains behind",
      fr: "La salle d’El Muro : tables en bois sculpté, baies vitrées et la montagne au fond",
    },
  },
  // Frente de El Muro al anochecer, con las guirnaldas encendidas (sesión de Lenga Studio, 26/11/2026). Portada.
  fachada: {
    origin: "el-muro",
    alt: {
      es: "El frente de El Muro al anochecer: la casa de madera con las luces encendidas, el cartel tallado y los cerros detrás",
      en: "El Muro's front at dusk: the wooden house with its lights on, the carved sign and the hills behind",
      fr: "La façade d’El Muro à la tombée du jour : la maison en bois éclairée, l’enseigne sculptée et les collines derrière",
    },
  },
  // El asador del patio con el cordero en la cruz (sesión del 5/12/2026). Foto de "La casa".
  "asador-patio": {
    origin: "el-muro",
    alt: {
      es: "Cordero en la cruz sobre las brasas en el patio de El Muro; al lado, el asador mira el fuego y detrás asoma el cerro",
      en: "Lamb on the cross over the embers in El Muro's yard; beside it, the cook watches the fire with the mountain behind",
      fr: "Agneau à la croix sur les braises dans la cour d’El Muro ; à côté, l’asador surveille le feu, la montagne derrière",
    },
  },
  "torre-atardecer": {
    origin: "lenga",
    credit: "Lenga Studio · El Chaltén",
    alt: {
      es: "Atardecer sobre el cordón del Cerro Torre",
      en: "Sunset over the Cerro Torre range",
      fr: "Coucher de soleil sur le massif du Cerro Torre",
    },
  },
  "torre-bn": {
    origin: "lenga",
    credit: "Lenga Studio · Cerro Torre",
    alt: {
      es: "Agujas del Cerro Torre entre nubes, en blanco y negro",
      en: "Cerro Torre spires among clouds, in black and white",
      fr: "Les aiguilles du Cerro Torre dans les nuages, en noir et blanc",
    },
  },
  "fuego-nieve": {
    origin: "reference",
    alt: { es: "Fuego encendido en la nieve", en: "A fire burning in the snow", fr: "Un feu allumé dans la neige" },
  },
  empanadas: {
    origin: "reference",
    alt: { es: "Empanadas doradas en un plato", en: "Golden empanadas on a plate", fr: "Empanadas dorées dans une assiette" },
  },
  // Platos de El Muro (sesión del 5/12/2026): Un día y miniaturas de la carta.
  goulash: {
    origin: "el-muro",
    alt: {
      es: "Goulash de El Muro con spätzle, una copa de vino tinto y una botella de El Chivo",
      en: "El Muro's goulash with spätzle, a glass of red wine and a bottle of El Chivo",
      fr: "Le goulasch d’El Muro aux spätzle, un verre de vin rouge et une bouteille d’El Chivo",
    },
  },
  lasagna: {
    origin: "el-muro",
    alt: {
      es: "Lasagna gratinada en su fuente, recién salida del horno",
      en: "Baked lasagna in its dish, fresh from the oven",
      fr: "Lasagnes gratinées dans leur plat, tout juste sorties du four",
    },
  },
  locro: {
    origin: "el-muro",
    alt: {
      es: "Locro en cazuela de barro, con maíz, porotos y pimentón",
      en: "Locro in a clay bowl, with corn, beans and paprika",
      fr: "Locro dans un bol en terre, au maïs, aux haricots et au paprika",
    },
  },
  lomo: {
    origin: "reference",
    alt: {
      es: "Lomo con espárragos y una copa de vino",
      en: "Tenderloin with asparagus and a glass of wine",
      fr: "Filet aux asperges et un verre de vin",
    },
  },
  "cordero-asador": {
    origin: "el-muro",
    alt: {
      es: "Cordero patagónico en la cruz, sobre las brasas del asador en el patio de El Muro, con el cerro detrás",
      en: "Patagonian lamb on the cross over the embers in El Muro's yard, with the mountain behind",
      fr: "Agneau de Patagonie à la croix sur les braises, dans la cour d’El Muro, la montagne derrière",
    },
  },
  "sopa-pan": {
    origin: "reference",
    alt: { es: "Sopa con pan", en: "Soup with bread", fr: "Soupe et pain" },
  },
  "sopa-calabaza": {
    origin: "reference",
    alt: { es: "Sopa de calabaza", en: "Pumpkin soup", fr: "Soupe de potiron" },
  },
  "guiso-oscuro": {
    origin: "reference",
    alt: { es: "Guiso en una olla", en: "Stew in a pot", fr: "Ragoût dans une cocotte" },
  },
  parrilla: {
    origin: "reference",
    alt: { es: "Carnes a la parrilla", en: "Meat on the grill", fr: "Viandes au gril" },
  },
  corte: {
    origin: "reference",
    alt: { es: "Corte de carne a la parrilla", en: "Grilled cut of beef", fr: "Pièce de bœuf grillée" },
  },
  bife: {
    origin: "el-muro",
    alt: {
      es: "Bife de chorizo con papas al horno, salsa criolla y una copa de vino tinto",
      en: "Sirloin steak with roast potatoes, salsa criolla and a glass of red wine",
      fr: "Faux-filet, pommes de terre au four, salsa criolla et un verre de vin rouge",
    },
  },
  pescado: {
    origin: "reference",
    alt: { es: "Pescado con verduras", en: "Fish with vegetables", fr: "Poisson aux légumes" },
  },
  lentejas: {
    origin: "reference",
    alt: { es: "Guiso de lentejas", en: "Lentil stew", fr: "Ragoût de lentilles" },
  },
  "tarta-manzana": {
    origin: "reference",
    alt: { es: "Tarta de manzana", en: "Apple pie", fr: "Tarte aux pommes" },
  },
  chocolate: {
    origin: "reference",
    alt: { es: "Postre de chocolate", en: "Chocolate dessert", fr: "Dessert au chocolat" },
  },
  flan: {
    origin: "reference",
    alt: { es: "Flan con dulce de leche", en: "Flan with dulce de leche", fr: "Flan au dulce de leche" },
  },
} as const satisfies Record<string, Image>;

export type ImageKey = keyof typeof images;

export type Variants = { width: number; height: number; widths: number[]; blur: string };
const variants = generated as Record<string, Variants>;

export function isImageKey(key: unknown): key is ImageKey {
  return typeof key === "string" && Object.hasOwn(images, key);
}

export function image(key: ImageKey): Image & { key: ImageKey; variants?: Variants } {
  return { key, ...images[key], variants: variants[key] };
}

/** URL de una variante generada por scripts/optimize-images.mjs. */
export function imageUrl(key: ImageKey, width: number, format: "avif" | "webp" = "webp") {
  return `/img/${key}-${width}.${format}`;
}

/** Variante por defecto: la primera de 800 px o más, o la más ancha si el original es más chico. */
export function defaultImageUrl(key: ImageKey, format: "avif" | "webp" = "webp"): string {
  const widths = variants[key]?.widths ?? [];
  if (!widths.length) return "";
  return imageUrl(key, widths.find((w) => w >= 800) ?? widths[widths.length - 1], format);
}

/** JPEG de 600 px con URL absoluta, para los mails (AD-6). undefined si la clave no está en el manifiesto. */
export function mailPhotoUrl(key: string): string | undefined {
  if (!isImageKey(key) || !variants[key]) return undefined;
  return `${SITE_URL}/img/${key}-600.jpg`;
}

/** Foto de una mesa para el widget, el ticket y la página de la reserva (de 800 px, WebP). */
export function tablePhotoUrl(key: string | undefined): string | undefined {
  if (!key || !isImageKey(key)) return undefined;
  return defaultImageUrl(key) || undefined;
}

export function hasReferencePhotos(keys: Iterable<ImageKey>): boolean {
  for (const c of keys) if (images[c].origin === "reference") return true;
  return false;
}
