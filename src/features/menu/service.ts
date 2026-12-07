import { isImageKey, image } from "@/content/images";
import { LOCALES, translate, type Locale } from "@/lib/i18n";
import { log } from "@/lib/log";
import { fail, ok, type Result } from "@/lib/result";
import type { MenuRepo } from "./port";
import type { RawMenu, Dish, DishView, MenuSectionView } from "./types";

const byOrder = <T extends { order: number }>(a: T, b: T) => a.order - b.order;

function subtitle(dish: Dish, locale: Locale): string {
  if (dish.description) return translate(dish.description, locale);
  // Sin descripción: el nombre en los otros idiomas, como en la carta impresa.
  const others = locale === "es" ? LOCALES.filter((i) => i !== "es") : (["es"] as const);
  const names = others.map((i) => (i === "es" ? dish.name.es : dish.name[i]?.trim())).filter(Boolean) as string[];
  const own = translate(dish.name, locale);
  return [...new Set(names)].filter((n) => n !== own).join(" · ");
}

export function dishView(dish: Dish, locale: Locale): DishView {
  let photo: string | undefined;
  if (dish.photo) {
    // Las fotos de referencia (stock) no van en la carta: un plato sin foto propia sale sin miniatura.
    if (isImageKey(dish.photo)) photo = image(dish.photo).origin === "reference" ? undefined : dish.photo;
    else log({ event: "carta_foto_desconocida", dish: dish.id, photo: dish.photo });
  }
  return {
    id: dish.id,
    name: translate(dish.name, locale),
    subtitle: subtitle(dish, locale),
    price: dish.price,
    photo,
    veggie: dish.veggie,
  };
}

/** Secciones visibles en orden, cada una con sus platos visibles en orden. Las secciones vacías no se muestran. */
export function buildMenu(menu: RawMenu, locale: Locale): MenuSectionView[] {
  return menu.sections
    .filter((s) => s.visible)
    .sort(byOrder)
    .map((s) => {
      const dishes = menu.dishes.filter((p) => p.visible && p.sectionId === s.id).sort(byOrder);
      return {
        id: s.id,
        name: translate(s.name, locale),
        veggie: dishes.length > 0 && dishes.every((p) => p.veggie),
        dishes: dishes.map((p) => dishView(p, locale)),
      };
    })
    .filter((s) => s.dishes.length > 0);
}

export async function getMenu(repo: MenuRepo, locale: Locale): Promise<Result<MenuSectionView[], "servicio_no_disponible">> {
  const r = await repo.readMenu();
  if (!r.ok) return fail(r.error);
  return ok(buildMenu(r.data, locale));
}

/** El plato de la casa (`plato_destacado` de Config), si existe y se ve en la carta: visible y en una sección visible. */
export function featuredDish(menu: RawMenu, id: string, locale: Locale): (DishView & { description?: string }) | null {
  if (!id) return null;
  const p = menu.dishes.find((x) => x.id === id && x.visible);
  if (!p || !menu.sections.some((s) => s.id === p.sectionId && s.visible)) return null;
  return { ...dishView(p, locale), description: p.description ? translate(p.description, locale) : undefined };
}
