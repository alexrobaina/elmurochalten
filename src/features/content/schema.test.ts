// Declarative content schemas (AD-21): columns, empty values, the zod derived from them and missing translations.
import { describe, expect, it } from "vitest";
import { DISH_SCHEMA, SECTION_SCHEMA, columnsOf, emptyValues, invalidColumns, missingTranslations, zodOf } from "./schema";

const isPhoto = (v: string) => v === "locro" || v.startsWith("https://ok/");
const dish = { ...emptyValues(DISH_SCHEMA), nombre_es: "Locro", precio: "45000", seccion_id: "tradicionales" };

describe("content schema", () => {
  it("a localized field is three columns", () => {
    expect(columnsOf(SECTION_SCHEMA)).toEqual(["nombre_es", "nombre_en", "nombre_fr", "visible"]);
    expect(columnsOf(DISH_SCHEMA)).toContain("descripcion_fr");
  });

  it("new item: empty texts, visible checked, veggie not", () => {
    expect(emptyValues(DISH_SCHEMA)).toMatchObject({ nombre_es: "", precio: "", foto: "", visible: true, veggie: false });
  });

  it("valid dish: integer price, trimmed texts, unknown keys dropped", () => {
    const r = zodOf(DISH_SCHEMA, { isPhoto }).safeParse({ ...dish, nombre_en: "  Locro stew ", precio: "45.000", hack: "x" });
    expect(r.success && r.data).toMatchObject({ nombre_en: "Locro stew", precio: 45000 });
    expect(r.success && "hack" in r.data).toBe(false);
  });

  it("empty nombre_es and a negative price: invalid_data with those columns", () => {
    const r = zodOf(DISH_SCHEMA, { isPhoto }).safeParse({ ...dish, nombre_es: "  ", precio: "-5" });
    expect(r.success).toBe(false);
    if (!r.success) expect(invalidColumns(r.error).sort()).toEqual(["nombre_es", "precio"]);
    expect(zodOf(DISH_SCHEMA, { isPhoto }).safeParse({ ...dish, precio: -5 }).success).toBe(false);
    expect(zodOf(DISH_SCHEMA, { isPhoto }).safeParse({ ...dish, precio: "$ 40.000,50" }).success).toBe(false);
  });

  it("translations are optional; too long is not", () => {
    expect(zodOf(DISH_SCHEMA, { isPhoto }).safeParse({ ...dish, nombre_fr: "" }).success).toBe(true);
    expect(zodOf(DISH_SCHEMA, { isPhoto }).safeParse({ ...dish, nombre_fr: "x".repeat(81) }).success).toBe(false);
  });

  it("photo: empty, or what isPhoto accepts", () => {
    const z = zodOf(DISH_SCHEMA, { isPhoto });
    expect(z.safeParse({ ...dish, foto: "locro" }).success).toBe(true);
    expect(z.safeParse({ ...dish, foto: "https://ok/x" }).success).toBe(true);
    expect(z.safeParse({ ...dish, foto: "https://other.example/x.jpg" }).success).toBe(false);
  });

  it("select: only the given options", () => {
    const z = zodOf(DISH_SCHEMA, { isPhoto, options: { sections: ["tradicionales"] } });
    expect(z.safeParse(dish).success).toBe(true);
    expect(z.safeParse({ ...dish, seccion_id: "otra" }).success).toBe(false);
  });

  it("checkboxes are real booleans", () => {
    expect(zodOf(SECTION_SCHEMA).safeParse({ nombre_es: "Postres", nombre_en: "", nombre_fr: "", visible: "TRUE" }).success).toBe(false);
  });

  it("missing translations: only of the texts filled in in Spanish", () => {
    expect(missingTranslations(DISH_SCHEMA, { ...dish, nombre_en: "Locro" })).toEqual(["fr"]);
    expect(missingTranslations(DISH_SCHEMA, { ...dish, nombre_en: "Locro", nombre_fr: "Locro", descripcion_es: "Con maíz" })).toEqual(["en", "fr"]);
  });
});
