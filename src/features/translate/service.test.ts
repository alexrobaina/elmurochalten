// "Traducir lo que falta" (AD-21, part 3), the I/O matrix with a fake translator: only the empty EN/FR fields with
// Spanish text are asked for and returned, the save rules apply to every translation, and a failure leaves nothing.
import { describe, expect, it, vi } from "vitest";
import { DISH_SCHEMA, SECTION_SCHEMA, emptyValues, type Values } from "@/features/content/schema";
import { textSchema } from "@/features/texts/schema";
import type { TranslationRequest, Translator } from "./port";
import { missingColumns, translateMissing, translationRuleError } from "./service";

/** Prefixes the locale, like the development translator; `override` replaces some answers. */
function fake(override: Record<string, string> = {}) {
  const calls: TranslationRequest[] = [];
  const t: Translator = {
    translate: vi.fn(async (req: TranslationRequest) => {
      calls.push(req);
      const data: Record<string, string> = {};
      for (const f of req.fields) for (const l of f.targets) data[`${f.column}_${l}`] = `${l.toUpperCase()} ${f.es}`;
      return { ok: true as const, data: { ...data, ...override } };
    }),
  };
  return { t, calls };
}

const dish = (v: Values): Values => ({ ...emptyValues(DISH_SCHEMA), precio: 40000, seccion_id: "principales", ...v });

describe("translateMissing", () => {
  it("new dish: fills the four EN/FR fields, sends only the Spanish texts", async () => {
    const { t, calls } = fake();
    const r = await translateMissing(DISH_SCHEMA, dish({ nombre_es: "Locro", descripcion_es: "Con zapallo y maíz" }), t);
    expect(r).toEqual({
      ok: true,
      data: {
        values: { nombre_en: "EN Locro", nombre_fr: "FR Locro", descripcion_en: "EN Con zapallo y maíz", descripcion_fr: "FR Con zapallo y maíz" },
        skipped: [],
      },
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].targets).toEqual(["en", "fr"]);
    expect(calls[0].fields.map((f) => [f.column, f.es, f.max])).toEqual([
      ["nombre", "Locro", 80],
      ["descripcion", "Con zapallo y maíz", 280],
    ]);
    // Nothing but the localized texts reaches the translator: no price, section or photo.
    expect(JSON.stringify(calls[0])).not.toContain("40000");
    expect(JSON.stringify(calls[0])).not.toContain("principales");
  });

  it("partial: a written translation is never replaced nor asked for", async () => {
    const { t, calls } = fake();
    const r = await translateMissing(DISH_SCHEMA, dish({ nombre_es: "Locro", nombre_en: "Locro stew", descripcion_es: "Con zapallo" }), t);
    expect(r.ok && r.data.values).toEqual({ nombre_fr: "FR Locro", descripcion_en: "EN Con zapallo", descripcion_fr: "FR Con zapallo" });
    expect(r.ok && "nombre_en" in r.data.values).toBe(false);
    expect(calls[0].fields.map((f) => [f.column, f.targets])).toEqual([
      ["nombre", ["fr"]],
      ["descripcion", ["en", "fr"]],
    ]);
  });

  it("nothing to translate (no Spanish, or EN/FR already written): no call", async () => {
    const { t } = fake();
    expect(await translateMissing(SECTION_SCHEMA, { ...emptyValues(SECTION_SCHEMA) }, t)).toEqual({ ok: false, error: "nothing_to_translate" });
    expect(await translateMissing(SECTION_SCHEMA, { nombre_es: "Postres", nombre_en: "Desserts", nombre_fr: "Desserts", visible: true }, t)).toEqual({
      ok: false,
      error: "nothing_to_translate",
    });
    expect(t.translate).not.toHaveBeenCalled();
  });

  it("whitespace-only fields count as empty, and Spanish is never a target", async () => {
    expect(missingColumns(SECTION_SCHEMA, { nombre_es: "  ", nombre_en: "", nombre_fr: "" })).toEqual([]);
    const m = missingColumns(SECTION_SCHEMA, { nombre_es: "Postres", nombre_en: "  ", nombre_fr: "Desserts" });
    expect(m.map((x) => x.targets)).toEqual([["en"]]);
  });

  it("site text with a placeholder: keeps {n}; the model is told so", async () => {
    const { t, calls } = fake();
    const schema = textSchema({ label: "Título", long: true });
    const r = await translateMissing(schema, { texto_es: "Hace {n} temporadas que cocinamos", texto_en: "", texto_fr: "" }, t);
    expect(r.ok && r.data.values).toEqual({ texto_en: "EN Hace {n} temporadas que cocinamos", texto_fr: "FR Hace {n} temporadas que cocinamos" });
    expect(calls[0].fields[0].rules.join(" ")).toContain("{n}");
  });

  it("a translation that loses {n}: that field isn't filled and is reported", async () => {
    const { t } = fake({ texto_fr: "Depuis des saisons" });
    const schema = textSchema({ label: "Título", long: true });
    const r = await translateMissing(schema, { texto_es: "Hace {n} temporadas", texto_en: "", texto_fr: "" }, t);
    expect(r).toEqual({ ok: true, data: { values: { texto_en: "EN Hace {n} temporadas" }, skipped: ["texto_fr"] } });
  });

  it("too long for the field, or italics that the Spanish doesn't have: skipped", async () => {
    const { t } = fake({ nombre_en: "x".repeat(61), nombre_fr: "*Desserts*" });
    const r = await translateMissing(SECTION_SCHEMA, { nombre_es: "Postres", nombre_en: "", nombre_fr: "", visible: true }, t);
    expect(r).toEqual({ ok: true, data: { values: {}, skipped: ["nombre_en", "nombre_fr"] } });
  });

  it("italics: required where the Spanish has them; line breaks dropped in a one-line field", async () => {
    expect(translationRuleError("Slow-cooked mountain food", "Cocina de montaña, *a fuego lento*")).toBe("italics");
    expect(translationRuleError("Mountain food, *slow-cooked*", "Cocina de montaña, *a fuego lento*")).toBeNull();
    const { t } = fake({ nombre_en: "Sweet\nthings" });
    const r = await translateMissing(SECTION_SCHEMA, { nombre_es: "Postres", nombre_en: "", nombre_fr: "x", visible: true }, t);
    expect(r.ok && r.data.values).toEqual({ nombre_en: "Sweet things" });
  });

  it("the caller's check (the site text rules) also applies", async () => {
    const { t } = fake();
    const check = vi.fn((column: string) => (column === "texto_fr" ? "Sacá los corchetes" : null));
    const r = await translateMissing(textSchema({ label: "x" }), { texto_es: "Hola", texto_en: "", texto_fr: "" }, t, check);
    expect(r).toEqual({ ok: true, data: { values: { texto_en: "EN Hola" }, skipped: ["texto_fr"] } });
  });

  it("API down, slow or without an answer: translate_failed and nothing filled", async () => {
    const down: Translator = { translate: async () => ({ ok: false, error: "translate_failed" }) };
    const throws: Translator = { translate: async () => Promise.reject(new Error("timeout")) };
    const values = dish({ nombre_es: "Locro" });
    expect(await translateMissing(DISH_SCHEMA, values, down)).toEqual({ ok: false, error: "translate_failed" });
    expect(await translateMissing(DISH_SCHEMA, values, throws)).toEqual({ ok: false, error: "translate_failed" });
  });

  it("a column missing from the answer is skipped, not filled with nothing", async () => {
    const partial: Translator = { translate: async () => ({ ok: true, data: { nombre_en: "Locro" } }) };
    const r = await translateMissing(SECTION_SCHEMA, { nombre_es: "Locro", nombre_en: "", nombre_fr: "", visible: true }, partial);
    expect(r).toEqual({ ok: true, data: { values: { nombre_en: "Locro" }, skipped: ["nombre_fr"] } });
  });
});
