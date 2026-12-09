// "Traducir lo que falta", form side: what a translation that arrives after the wait may fill in.
import { describe, expect, it } from "vitest";
import { DISH_SCHEMA, SECTION_SCHEMA, emptyValues } from "@/features/content/schema";
import { appliedLocales, fillEmpty } from "./fill-empty";

const sent = { ...emptyValues(DISH_SCHEMA), nombre_es: "Locro", descripcion_es: "Con zapallo" };
const translated = { nombre_en: "Locro stew", nombre_fr: "Locro", descripcion_en: "With squash", descripcion_fr: "Au potiron" };

describe("fillEmpty", () => {
  it("fills every empty field when nothing changed", () => {
    const r = fillEmpty(sent, sent, translated, DISH_SCHEMA);
    expect(r.applied).toEqual(["nombre_en", "nombre_fr", "descripcion_en", "descripcion_fr"]);
    expect(r.values).toMatchObject(translated);
    expect(r.staleSpanish).toBe(false);
  });

  it("keeps what was typed during the wait", () => {
    const r = fillEmpty(sent, { ...sent, nombre_en: "House locro" }, translated, DISH_SCHEMA);
    expect(r.values.nombre_en).toBe("House locro");
    expect(r.applied).not.toContain("nombre_en");
    expect(r.applied).toContain("nombre_fr");
  });

  it("whitespace-only counts as empty", () => {
    const r = fillEmpty(sent, { ...sent, nombre_en: "   " }, translated, DISH_SCHEMA);
    expect(r.values.nombre_en).toBe("Locro stew");
  });

  it("drops the translations of a Spanish text that changed while waiting", () => {
    const r = fillEmpty(sent, { ...sent, descripcion_es: "Con zapallo y maíz" }, translated, DISH_SCHEMA);
    expect(r.applied).toEqual(["nombre_en", "nombre_fr"]);
    expect(r.values.descripcion_en).toBe("");
    expect(r.staleSpanish).toBe(true);
  });

  it("everything typed meanwhile: nothing applied", () => {
    const typed = { ...sent, nombre_en: "a", nombre_fr: "b", descripcion_en: "c", descripcion_fr: "d" };
    expect(fillEmpty(sent, typed, translated, DISH_SCHEMA).applied).toEqual([]);
  });

  it("ignores columns that aren't EN/FR of a localized field", () => {
    const r = fillEmpty(sent, sent, { precio: 1, nombre_es: "Otro", visible: false }, DISH_SCHEMA);
    expect(r.applied).toEqual([]);
    expect(r.values.nombre_es).toBe("Locro");
  });

  it("appliedLocales names only the filled locales", () => {
    expect(appliedLocales(SECTION_SCHEMA, ["nombre_fr"])).toEqual(["fr"]);
    expect(appliedLocales(DISH_SCHEMA, ["descripcion_en", "nombre_fr"])).toEqual(["en", "fr"]);
  });
});
