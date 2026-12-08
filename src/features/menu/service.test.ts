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

describe("menu", () => {
  it("sorts sections and dishes, and hides what is not visible", () => {
    const view = buildMenu(menu, "es");
    expect(view.map((s) => s.id)).toEqual(["v", "s"]);
    expect(view[1].dishes.map((p) => p.id)).toEqual(["trucha", "lomo"]);
  });

  it("missing translation: /fr shows the Spanish name", () => {
    const view = buildMenu(menu, "fr");
    expect(view[1].name).toBe("Principales");
    expect(view[1].dishes.find((p) => p.id === "lomo")?.name).toBe("Lomo");
    expect(view[1].dishes.find((p) => p.id === "trucha")?.name).toBe("Truite");
  });

  it("below the name: the other locales, or Spanish", () => {
    const [, s] = buildMenu(menu, "es");
    expect(s.dishes[0].subtitle).toBe("Trout · Truite");
    expect(buildMenu(menu, "en")[1].dishes[0].subtitle).toBe("Trucha");
  });

  it("drops photos that are not in the manifest", () => {
    const view = buildMenu(menu, "es");
    expect(view[1].dishes[0].photo).toBeUndefined();
    expect(view[0].dishes[0].photo).toBe("locro");
    expect(view[0].veggie).toBe(true);
  });

  it("uploaded photos (Blob host + our path layout) are kept; someone else's URL is dropped", () => {
    const uploaded = "https://abc123xyz.public.blob.vercel-storage.com/carta/guiso/01JDQ8Z6V3X9K2M4N5P6Q7R8S9-1200.webp";
    const withUpload: RawMenu = { ...menu, dishes: menu.dishes.map((p) => (p.id === "guiso" ? { ...p, photo: uploaded } : p.id === "lomo" ? { ...p, photo: "https://example.com/lomo.jpg" } : p)) };
    const view = buildMenu(withUpload, "es");
    expect(view[0].dishes[0].photo).toBe(uploaded);
    expect(view[1].dishes.find((p) => p.id === "lomo")?.photo).toBeUndefined();
  });

  it("does not show reference photos in the menu", () => {
    const withReference: RawMenu = { ...menu, dishes: menu.dishes.map((p) => (p.id === "guiso" ? { ...p, photo: "lentejas" } : p)) };
    expect(buildMenu(withReference, "es")[0].dishes[0].photo).toBeUndefined();
  });

  it("featured dish by id, only if visible", () => {
    expect(featuredDish(menu, "trucha", "en")?.name).toBe("Trout");
    expect(featuredDish(menu, "oculto", "es")).toBeNull();
    expect(featuredDish(menu, "", "es")).toBeNull();
  });

  it("featured dish: not if its section is hidden or missing", () => {
    expect(featuredDish(menu, "huerfano", "es")).toBeNull();
    const noSection = { ...menu, dishes: [...menu.dishes, dish({ id: "perdido", sectionId: "no-existe" })] };
    expect(featuredDish(noSection, "perdido", "es")).toBeNull();
  });

  it("Sheets down: getMenu returns service_unavailable", async () => {
    const r = await getMenu({ readMenu: async () => fail("service_unavailable" as const) }, "es");
    expect(r).toEqual({ ok: false, error: "service_unavailable" });
  });

  it("local data: /fr names are in French and prices match the PDF", async () => {
    const r = await getMenu(menuRepo, "fr");
    if (!r.ok) throw new Error("no menu");
    const dishes = Object.fromEntries(r.data.flatMap((s) => s.dishes).map((p) => [p.id, p]));
    expect(dishes["cordero-patagonico"]).toMatchObject({ name: "Agneau de Patagonie grillé", price: 70000 });
    expect(dishes["goulash-de-cordero"]).toMatchObject({ name: "Goulasch d’agneau", price: 40000 });
    expect(dishes["parrilla-para-4"]).toMatchObject({ name: "Barbecue argentin pour 4", price: 220000 });
    expect(dishes["empanada-de-carne"].price).toBe(6000);
    expect(dishes["flan-casero"].price).toBe(15000);
    expect(r.data.map((s) => s.name)).toEqual(["Entrées", "Cuisine de montagne", "Plats traditionnels", "Plats principaux", "Plats végétariens", "Desserts"]);
  });
});
