import type { LocalizedText } from "@/lib/i18n";

// Hojas Secciones y Carta (ver arquitectura, modelo de datos). Las editan personas; la app solo lee (AD-2).
export type MenuSection = { id: string; order: number; name: LocalizedText; visible: boolean };

export type Dish = {
  id: string;
  sectionId: string;
  order: number;
  name: LocalizedText;
  description?: LocalizedText;
  /** Entero en pesos. */
  price: number;
  /** Clave del manifiesto src/content/images.ts. */
  photo?: string;
  veggie: boolean;
  visible: boolean;
};

export type RawMenu = { sections: MenuSection[]; dishes: Dish[] };

/** Plato listo para mostrar en un idioma. */
export type DishView = {
  id: string;
  name: string;
  /** Debajo del nombre: la descripción, o el nombre en los otros idiomas. */
  subtitle: string;
  price: number;
  photo?: string;
  veggie: boolean;
};

export type MenuSectionView = { id: string; name: string; veggie: boolean; dishes: DishView[] };
