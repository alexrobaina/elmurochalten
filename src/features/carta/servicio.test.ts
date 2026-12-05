import { describe, expect, it } from "vitest";
import { armarCarta, getCarta, platoDestacado } from "./servicio";
import type { CartaCruda, Plato } from "./tipos";
import { cartaRepo } from "@/adapters/local";
import { falla } from "@/lib/resultado";

const plato = (p: Partial<Plato> & { id: string }): Plato => ({
  seccionId: "s",
  orden: 1,
  nombre: { es: p.id },
  precio: 1000,
  veggie: false,
  visible: true,
  ...p,
});

const carta: CartaCruda = {
  secciones: [
    { id: "s", orden: 2, nombre: { es: "Principales", en: "Mains" }, visible: true },
    { id: "v", orden: 1, nombre: { es: "Veggie", fr: "Végétarien" }, visible: true },
    { id: "o", orden: 3, nombre: { es: "Oculta" }, visible: false },
  ],
  platos: [
    plato({ id: "lomo", orden: 2, nombre: { es: "Lomo", en: "Tenderloin", fr: "" } }),
    plato({ id: "trucha", orden: 1, nombre: { es: "Trucha", en: "Trout", fr: "Truite" }, foto: "no-existe" }),
    plato({ id: "guiso", seccionId: "v", nombre: { es: "Guiso", en: "Stew" }, veggie: true, foto: "locro" }),
    plato({ id: "oculto", visible: false }),
    plato({ id: "huerfano", seccionId: "o" }),
  ],
};

describe("carta", () => {
  it("ordena secciones y platos, y oculta lo no visible", () => {
    const vista = armarCarta(carta, "es");
    expect(vista.map((s) => s.id)).toEqual(["v", "s"]);
    expect(vista[1].platos.map((p) => p.id)).toEqual(["trucha", "lomo"]);
  });

  it("traducción faltante: en /fr se muestra el nombre en español", () => {
    const vista = armarCarta(carta, "fr");
    expect(vista[1].nombre).toBe("Principales");
    expect(vista[1].platos.find((p) => p.id === "lomo")?.nombre).toBe("Lomo");
    expect(vista[1].platos.find((p) => p.id === "trucha")?.nombre).toBe("Truite");
  });

  it("debajo del nombre: los otros idiomas, o el español", () => {
    const [, s] = armarCarta(carta, "es");
    expect(s.platos[0].bajada).toBe("Trout · Truite");
    expect(armarCarta(carta, "en")[1].platos[0].bajada).toBe("Trucha");
  });

  it("descarta fotos que no están en el manifiesto", () => {
    const vista = armarCarta(carta, "es");
    expect(vista[1].platos[0].foto).toBeUndefined();
    expect(vista[0].platos[0].foto).toBe("locro");
    expect(vista[0].veggie).toBe(true);
  });

  it("no muestra fotos de referencia en la carta", () => {
    const conReferencia: CartaCruda = { ...carta, platos: carta.platos.map((p) => (p.id === "guiso" ? { ...p, foto: "lentejas" } : p)) };
    expect(armarCarta(conReferencia, "es")[0].platos[0].foto).toBeUndefined();
  });

  it("plato destacado por id, solo si está visible", () => {
    expect(platoDestacado(carta, "trucha", "en")?.nombre).toBe("Trout");
    expect(platoDestacado(carta, "oculto", "es")).toBeNull();
    expect(platoDestacado(carta, "", "es")).toBeNull();
  });

  it("plato destacado: no si su sección está oculta o no existe", () => {
    expect(platoDestacado(carta, "huerfano", "es")).toBeNull();
    const sinSeccion = { ...carta, platos: [...carta.platos, plato({ id: "perdido", seccionId: "no-existe" })] };
    expect(platoDestacado(sinSeccion, "perdido", "es")).toBeNull();
  });

  it("Sheets caído: getCarta devuelve servicio_no_disponible", async () => {
    const r = await getCarta({ leerCarta: async () => falla("servicio_no_disponible" as const) }, "es");
    expect(r).toEqual({ ok: false, error: "servicio_no_disponible" });
  });

  it("datos locales: en /fr los nombres están en francés y los precios coinciden con el PDF", async () => {
    const r = await getCarta(cartaRepo, "fr");
    if (!r.ok) throw new Error("sin carta");
    const platos = Object.fromEntries(r.data.flatMap((s) => s.platos).map((p) => [p.id, p]));
    expect(platos["cordero-patagonico"]).toMatchObject({ nombre: "Agneau de Patagonie grillé", precio: 70000 });
    expect(platos["goulash-de-cordero"]).toMatchObject({ nombre: "Goulasch d’agneau", precio: 40000 });
    expect(platos["parrilla-para-4"]).toMatchObject({ nombre: "Barbecue argentin pour 4", precio: 220000 });
    expect(platos["empanada-de-carne"].precio).toBe(6000);
    expect(platos["flan-casero"].precio).toBe(15000);
    expect(r.data.map((s) => s.nombre)).toEqual(["Entrées", "Cuisine de montagne", "Plats traditionnels", "Plats principaux", "Plats végétariens", "Desserts"]);
  });
});
