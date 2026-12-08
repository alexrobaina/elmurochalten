import type { LocalizedText } from "@/lib/i18n";

// Secciones and Carta sheets (see architecture, data model). People edit them in the spreadsheet and in the panel's
// "Carta" screen (AD-2, AD-21).
export type MenuSection = { id: string; order: number; name: LocalizedText; visible: boolean };

export type Dish = {
  id: string;
  sectionId: string;
  order: number;
  name: LocalizedText;
  description?: LocalizedText;
  /** Integer, in pesos. */
  price: number;
  /** Key in the src/content/images.ts manifest or URL of a photo uploaded from the panel (AD-11, AD-21). Unvalidated. */
  photo?: string;
  veggie: boolean;
  visible: boolean;
};

export type RawMenu = { sections: MenuSection[]; dishes: Dish[] };

/** Dish ready to display in one locale. */
export type DishView = {
  id: string;
  name: string;
  /** Below the name: the description, or the name in the other locales. */
  subtitle: string;
  price: number;
  /** Manifest key or uploaded photo URL (already validated): see `Photo`. */
  photo?: string;
  veggie: boolean;
};

export type MenuSectionView = { id: string; name: string; veggie: boolean; dishes: DishView[] };
