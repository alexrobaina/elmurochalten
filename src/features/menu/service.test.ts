import { describe, expect, it } from "vitest";
import { buildMenu, getMenu, featuredDish } from "./service";
import type { RawMenu, Dish } from "./types";
import { menuRepo } from "@/adapters/local";
import { fail } from "@/lib/result";

const dish = (p: Partial<Dish> & { id: string }): Dish => ({
  sectionId: "s",
  order: 1,
  name: { es: p.id },
  price: 1000,
  veggie: false,
  visible: true,
  ...p,
});

const menu: RawMenu = {
  sections: [
    { id: "s", order: 2, name: { es: "Principales", en: "Mains" }, visible: true },
    { id: "v", order: 1, name: { es: "Veggie", fr: "Végétarien" }, visible: true },
    { id: "o", order: 3, name: { es: "Oculta" }, visible: false },
  ],
  dishes: [
    dish({ id: "lomo", order: 2, name: { es: "Lomo", en: "Tenderloin", fr: "" } }),
    dish({ id: "trucha", order: 1, name: { es: "Trucha", en: "Trout", fr: "Truite" }, photo: "no-existe" }),
    dish({ id: "guiso", sectionId: "v", name: { es: "Guiso", en: "Stew" }, veggie: true, photo: "locro" }),
    dish({ id: "oculto", visible: false }),
    dish({ id: "huerfano", sectionId: "o" }),
  ],
};

describe("carta", () => {
  it("ordena secciones y platos, y oculta lo no visible", () => {
    const view = buildMenu(menu, "es");
    expect(view.map((s) => s.id)).toEqual(["v", "s"]);
    expect(view[1].dishes.map((p) => p.id)).toEqual(["trucha", "lomo"]);
  });

  it("traducción faltante: en /fr se muestra el nombre en español", () => {
    const view = buildMenu(menu, "fr");
    expect(view[1].name).toBe("Principales");
    expect(view[1].dishes.find((p) => p.id === "lomo")?.name).toBe("Lomo");
    expect(view[1].dishes.find((p) => p.id === "trucha")?.name).toBe("Truite");
  });

  it("debajo del nombre: los otros idiomas, o el español", () => {
    const [, s] = buildMenu(menu, "es");
    expect(s.dishes[0].subtitle).toBe("Trout · Truite");
    expect(buildMenu(menu, "en")[1].dishes[0].subtitle).toBe("Trucha");
  });

  it("descarta fotos que no están en el manifiesto", () => {
    const view = buildMenu(menu, "es");
    expect(view[1].dishes[0].photo).toBeUndefined();
    expect(view[0].dishes[0].photo).toBe("locro");
    expect(view[0].veggie).toBe(true);
  });

  it("no muestra fotos de referencia en la carta", () => {
    const withReference: RawMenu = { ...menu, dishes: menu.dishes.map((p) => (p.id === "guiso" ? { ...p, photo: "lentejas" } : p)) };
    expect(buildMenu(withReference, "es")[0].dishes[0].photo).toBeUndefined();
  });

  it("plato destacado por id, solo si está visible", () => {
    expect(featuredDish(menu, "trucha", "en")?.name).toBe("Trout");
    expect(featuredDish(menu, "oculto", "es")).toBeNull();
    expect(featuredDish(menu, "", "es")).toBeNull();
  });

  it("plato destacado: no si su sección está oculta o no existe", () => {
    expect(featuredDish(menu, "huerfano", "es")).toBeNull();
    const noSection = { ...menu, dishes: [...menu.dishes, dish({ id: "perdido", sectionId: "no-existe" })] };
    expect(featuredDish(noSection, "perdido", "es")).toBeNull();
  });

  it("Sheets caído: getCarta devuelve servicio_no_disponible", async () => {
    const r = await getMenu({ readMenu: async () => fail("servicio_no_disponible" as const) }, "es");
    expect(r).toEqual({ ok: false, error: "servicio_no_disponible" });
  });

  it("datos locales: en /fr los nombres están en francés y los precios coinciden con el PDF", async () => {
    const r = await getMenu(menuRepo, "fr");
    if (!r.ok) throw new Error("sin carta");
    const dishes = Object.fromEntries(r.data.flatMap((s) => s.dishes).map((p) => [p.id, p]));
    expect(dishes["cordero-patagonico"]).toMatchObject({ name: "Agneau de Patagonie grillé", price: 70000 });
    expect(dishes["goulash-de-cordero"]).toMatchObject({ name: "Goulasch d’agneau", price: 40000 });
    expect(dishes["parrilla-para-4"]).toMatchObject({ name: "Barbecue argentin pour 4", price: 220000 });
    expect(dishes["empanada-de-carne"].price).toBe(6000);
    expect(dishes["flan-casero"].price).toBe(15000);
    expect(r.data.map((s) => s.name)).toEqual(["Entrées", "Cuisine de montagne", "Plats traditionnels", "Plats principaux", "Plats végétariens", "Desserts"]);
  });
});
