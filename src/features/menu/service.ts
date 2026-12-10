import { isImageKey, image } from "@/content/images";
import { isUploadedPhoto } from "@/features/photos/urls";
import { DEFAULT_ENABLED, translate, type Locale } from "@/lib/i18n";
import { log } from "@/lib/log";
import { fail, ok, type Result } from "@/lib/result";
import type { MenuRepo } from "./port";
import type { RawMenu, Dish, DishView, MenuSectionView } from "./types";

const byOrder = <T extends { order: number }>(a: T, b: T) => a.order - b.order;

/** The printed menu's other languages: the Spanish page shows a dish's name in these, if the site has them on. */
const PRINTED: readonly Locale[] = ["en", "fr"];

function subtitle(dish: Dish, locale: Locale, enabled: readonly Locale[]): string {
  if (dish.description) return translate(dish.description, locale);
  // No description: the name in the other locales, as on the printed menu (English and French under the Spanish name;
  // the Spanish name under any other). Never seven names: the newer languages stay on their own pages.
  const others = locale === "es" ? PRINTED.filter((i) => enabled.includes(i)) : (["es"] as const);
  const names = others.map((i) => (i === "es" ? dish.name.es : dish.name[i]?.trim())).filter(Boolean) as string[];
  const own = translate(dish.name, locale);
  return [...new Set(names)].filter((n) => n !== own).join(" · ");
}

/** A valid `Carta.foto`: a manifest key or a photo uploaded from the panel (AD-11, AD-21). */
export const isMenuPhoto = (v: string) => isImageKey(v) || isUploadedPhoto(v);

export function dishView(dish: Dish, locale: Locale, enabled: readonly Locale[] = DEFAULT_ENABLED): DishView {
  let photo: string | undefined;
  if (dish.photo) {
    // Reference (stock) photos are not used in the menu: a dish without its own photo gets no thumbnail.
    if (isImageKey(dish.photo)) photo = image(dish.photo).origin === "reference" ? undefined : dish.photo;
    // An uploaded photo is El Muro's own (origin el-muro).
    else if (isUploadedPhoto(dish.photo)) photo = dish.photo;
    // Any other value (an unknown key or someone else's URL) is dropped and logged, without the value: it may be a long URL.
    else log({ event: "menu_photo_unknown", dish: dish.id });
  }
  return {
    id: dish.id,
    name: translate(dish.name, locale),
    subtitle: subtitle(dish, locale, enabled),
    price: dish.price,
    photo,
    veggie: dish.veggie,
  };
}

/**
 * Visible sections in order, each with its visible dishes in order. Empty sections are not shown. `enabled`: the site's
 * languages (AD-9), for the names under a dish without description.
 */
export function buildMenu(menu: RawMenu, locale: Locale, enabled: readonly Locale[] = DEFAULT_ENABLED): MenuSectionView[] {
  return menu.sections
    .filter((s) => s.visible)
    .sort(byOrder)
    .map((s) => {
      const dishes = menu.dishes.filter((p) => p.visible && p.sectionId === s.id).sort(byOrder);
      return {
        id: s.id,
        name: translate(s.name, locale),
        veggie: dishes.length > 0 && dishes.every((p) => p.veggie),
        dishes: dishes.map((p) => dishView(p, locale, enabled)),
      };
    })
    .filter((s) => s.dishes.length > 0);
}

export async function getMenu(repo: MenuRepo, locale: Locale): Promise<Result<MenuSectionView[], "service_unavailable">> {
  const r = await repo.readMenu();
  if (!r.ok) return fail(r.error);
  return ok(buildMenu(r.data, locale));
}

/** The signature dish (`plato_destacado` in Config), if it exists and shows in the menu: visible and in a visible section. */
export function featuredDish(menu: RawMenu, id: string, locale: Locale, enabled: readonly Locale[] = DEFAULT_ENABLED): (DishView & { description?: string }) | null {
  if (!id) return null;
  const p = menu.dishes.find((x) => x.id === id && x.visible);
  if (!p || !menu.sections.some((s) => s.id === p.sectionId && s.visible)) return null;
  return { ...dishView(p, locale, enabled), description: p.description ? translate(p.description, locale) : undefined };
}
