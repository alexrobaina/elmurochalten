import type { LocalizedText } from "@/lib/i18n";

// Secciones and Carta sheets (see architecture, data model). People edit them; the app only reads (AD-2).
export type MenuSection = { id: string; order: number; name: LocalizedText; visible: boolean };

export type Dish = {
  id: string;
  sectionId: string;
  order: number;
  name: LocalizedText;
  description?: LocalizedText;
  /** Integer, in pesos. */
  price: number;
  /** Key in the src/content/images.ts manifest. */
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
  photo?: string;
  veggie: boolean;
};

export type MenuSectionView = { id: string; name: string; veggie: boolean; dishes: DishView[] };
