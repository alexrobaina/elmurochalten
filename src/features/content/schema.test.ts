// Declarative content schemas (AD-21): columns, empty values, the zod derived from them and missing translations.
import { describe, expect, it } from "vitest";
import { DISH_SCHEMA, SECTION_SCHEMA, columnsOf, emptyValues, invalidColumns, missingTranslations, zodOf, type EntitySchema } from "./schema";

const isPhoto = (v: string) => v === "locro" || v.startsWith("https://ok/");
const dish = { ...emptyValues(DISH_SCHEMA), nombre_es: "Locro", precio: "45000", seccion_id: "tradicionales" };

describe("content schema", () => {
  it("a localized field is one column per locale (eight, AD-9)", () => {
    expect(columnsOf(SECTION_SCHEMA)).toEqual(["nombre_es", "nombre_en", "nombre_fr", "nombre_de", "nombre_pt", "nombre_zh", "nombre_ru", "nombre_he", "visible"]);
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

  describe("field types added for Ajustes (part 3b)", () => {
    const schema: EntitySchema = {
      name: "x",
      label: "X",
      fields: [
        { name: "hora", label: "Hora", type: "time", required: true },
        { name: "mail", label: "Mail", type: "email" },
        { name: "tel", label: "Tel", type: "phone" },
        { name: "n", label: "N", type: "integer", required: true, min: 1, max: 10 },
        { name: "opt", label: "Opt", type: "select", options: "o", empty: "Ninguno" },
        { name: "on", label: "On", type: "checkbox", default: true },
      ],
    };
    const ok = { hora: "20:30", mail: "", tel: "", n: 1, opt: "", on: true };
    const z = zodOf(schema, { options: { o: ["a"] }, valid: { tel: (v) => v.startsWith("+54") } });

    it("time: HH:mm, 9:00 becomes 09:00", () => {
      expect(z.safeParse({ ...ok, hora: "9:00" }).data?.hora).toBe("09:00");
      for (const hora of ["24:00", "20:60", "20", ""]) expect(z.safeParse({ ...ok, hora }).success, hora).toBe(false);
    });

    it("email and phone: empty or valid; the server's extra rule runs on non-empty values only", () => {
      expect(z.safeParse({ ...ok, mail: "hola@elmuro.com", tel: "+54 9 2962 12-3456" }).success).toBe(true);
      expect(z.safeParse({ ...ok, mail: "hola@" }).success).toBe(false);
      expect(z.safeParse({ ...ok, tel: "2962 123456" }).success).toBe(false);
    });

    it("integer: min and max", () => {
      expect(z.safeParse({ ...ok, n: 0 }).success).toBe(false);
      expect(z.safeParse({ ...ok, n: "10" }).data?.n).toBe(10);
    });

    it("optional select: empty, or one of the options", () => {
      expect(z.safeParse({ ...ok, opt: "a" }).success).toBe(true);
      expect(z.safeParse({ ...ok, opt: "b" }).success).toBe(false);
    });

    it("defaults: emptyValues takes each field's default", () => {
      expect(emptyValues(schema)).toEqual({ hora: "", mail: "", tel: "", n: "", opt: "", on: true });
    });
  });
});
