// Site texts (AD-21, part 2): what the site takes from the Textos tab and what the panel accepts.
import { describe, expect, it } from "vitest";
import { dictionaries } from "@/content/dictionaries";
import { textOverrides, validTextValues, codeTexts, textValues, staleLocales, codeLocales, textBase } from "./service";
import { textErrorText, textMax } from "./schema";
import { editableText } from "@/content/editable-texts";
import { LOCALES } from "@/lib/i18n";

const row = (key: string, es = "", en = "", fr = "") => ({ key, es, en, fr, de: "", pt: "", zh: "", ru: "", he: "" });

describe("textOverrides", () => {
  it("per locale, only non-empty cells", () => {
    expect(textOverrides([row("h.lede", "Nueva bajada")])).toEqual({ es: { "h.lede": "Nueva bajada" } });
    expect(textOverrides([row("h.lede", "", "New lede", "  ")])).toEqual({ en: { "h.lede": "New lede" } });
    expect(textOverrides([])).toEqual({});
  });

  it("drops unknown and non-editable keys (form, WhatsApp, SEO, accessibility)", () => {
    const rows = ["nope", "w.grupo", "wa.reserva", "meta.title", "h.aria", "t.title", "e.invalid_data"].map((k) => row(k, "x {max} {dia} {hora} {personas} {nombre}"));
    expect(textOverrides(rows)).toEqual({});
  });

  it("drops a text whose {placeholders} aren't the code text's, or too long; the code text stays", () => {
    expect(textOverrides([row("m.title", "Cocinamos hace {x} años", "For {n} seasons we cook", "{n} {n}")])).toEqual({ en: { "m.title": "For {n} seasons we cook" } });
    // No placeholder is required (12/12/2026): a title without {n} is shown.
    expect(textOverrides([row("m.title", "Nuestra especialidad, el cordero patagónico")])).toEqual({ es: { "m.title": "Nuestra especialidad, el cordero patagónico" } });
    expect(textOverrides([row("h.lede", "x".repeat(601))])).toEqual({});
    expect(textOverrides([row("h.lede", "{n} años")])).toEqual({});
  });

  it("drops what the site can't show well: stray or odd asterisks, draft markers, a label over its maximum", () => {
    expect(textOverrides([row("h.lede", "Con *cursiva*")])).toEqual({});
    expect(textOverrides([row("d1.t", "Cocina *lenta", "Slow *cooking*")])).toEqual({ en: { "d1.t": "Slow *cooking*" } });
    expect(textOverrides([row("h.lede", "[a completar]"), row("m.body", "Boceto")])).toEqual({});
    expect(textOverrides([row("badge", "x".repeat(80)), row("h.k1", "Dónde queda")])).toEqual({ es: { "h.k1": "Dónde queda" } });
  });
});

describe("validTextValues", () => {
  const values = (es = "", en = "", fr = "") => ({ texto_es: es, texto_en: en, texto_fr: fr });

  it("m.title without {n} is fine (12/12/2026); a placeholder the code text doesn't have is invalid_data with the field", () => {
    expect(validTextValues("m.title", values("Cocinamos para quienes bajan de la montaña."))).toMatchObject({ ok: true });
    expect(validTextValues("m.title", values("", "", "Depuis {x} saisons"))).toEqual({ ok: false, error: "invalid_data", detail: { fields: ["texto_fr"] } });
  });

  it("the same placeholders, in any place; empty is always fine (the code text)", () => {
    expect(validTextValues("m.title", values("Desde hace {n} temporadas, cocina de montaña."))).toMatchObject({ ok: true });
    expect(validTextValues("r.av", values("{tolerancia_min} min"))).toMatchObject({ ok: true });
    expect(validTextValues("h.lede", values("", "", ""))).toMatchObject({ ok: true });
    expect(validTextValues("c.t", values("Nuestra *carta*"))).toMatchObject({ ok: true, data: { texto_es: "Nuestra *carta*" } });
  });

  it("up to 600 characters; a non-editable key is invalid_data", () => {
    expect(validTextValues("h.lede", values("x".repeat(600)))).toMatchObject({ ok: true });
    expect(validTextValues("h.lede", values("x".repeat(601)))).toMatchObject({ ok: false, error: "invalid_data" });
    expect(validTextValues("w.grupo", values("x"))).toEqual({ ok: false, error: "invalid_data" });
    expect(validTextValues("h.lede", { texto_es: 3 })).toMatchObject({ ok: false, error: "invalid_data" });
  });

  it("italics only where the site renders them, and in pairs", () => {
    expect(validTextValues("d1.t", values("Cocina *lenta*"))).toMatchObject({ ok: true });
    expect(validTextValues("d1.t", values("Cocina *lenta"))).toEqual({ ok: false, error: "invalid_data", detail: { fields: ["texto_es"] } });
    expect(validTextValues("h.lede", values("Una bajada *con* cursiva"))).toEqual({ ok: false, error: "invalid_data", detail: { fields: ["texto_es"] } });
    expect(validTextValues("h.lede", values("", "Plain *stars*"))).toEqual({ ok: false, error: "invalid_data", detail: { fields: ["texto_en"] } });
  });

  it("draft markers (the draft guard's rule): rejected", () => {
    for (const text of ["[a completar]", "Una demo del salón", "Boceto de bajada", "Démo"]) expect(validTextValues("h.lede", values(text)), text).toMatchObject({ ok: false, error: "invalid_data" });
    expect(validTextValues("h.lede", values("Demostración de cocina"))).toMatchObject({ ok: true });
  });

  it("each place has its own maximum: a label or the badge can't take a paragraph", () => {
    expect(textMax(editableText("badge")!)).toBeLessThan(60);
    expect(textMax(editableText("h.lede")!)).toBe(600);
    expect(validTextValues("h.k1", values("x".repeat(16)))).toMatchObject({ ok: true });
    expect(validTextValues("h.k1", values("x".repeat(17)))).toMatchObject({ ok: false, error: "invalid_data" });
    expect(validTextValues("cta.mesa", values("Reservá tu mesa para esta noche en El Muro"))).toMatchObject({ ok: false, error: "invalid_data" });
  });

  it("textBase (the form's base): any strings, never the rules; a translation it doesn't carry is left out", () => {
    const long = "x".repeat(900);
    expect(textBase("m.title", values("Sin marcador", long, "[borrador]"))).toEqual({ ok: true, data: values("Sin marcador", long, "[borrador]") });
    expect(textBase("m.title", { texto_es: "", texto_en: "" })).toEqual({ ok: true, data: { texto_es: "", texto_en: "" } });
    expect(textBase("m.title", { texto_en: "" })).toEqual({ ok: false, error: "invalid_data" });
    expect(textBase("m.title", { texto_es: "", texto_de: 3 })).toEqual({ ok: false, error: "invalid_data" });
    expect(textBase("w.grupo", values())).toEqual({ ok: false, error: "invalid_data" });
    expect(textBase("h.lede", null)).toEqual({ ok: false, error: "invalid_data" });
  });
});

describe("helpers", () => {
  it("codeTexts, textValues and codeLocales (the list's mark)", () => {
    expect(codeTexts("h.lede")).toEqual(Object.fromEntries(LOCALES.map((l) => [`texto_${l}`, dictionaries[l]["h.lede"]])));
    expect(textValues()).toEqual(Object.fromEntries(LOCALES.map((l) => [`texto_${l}`, ""])));
    // Only the enabled languages are "still on the code text" (AD-9).
    expect(codeLocales(textValues(row("h.lede", "Nueva")), ["es", "en", "de"])).toEqual(["en", "de"]);
    expect(codeLocales(textValues(row("h.lede", "Nueva")))).toEqual(["en", "fr"]);
    expect(codeLocales(textValues(row("h.lede", "Nueva", "New")))).toEqual(["fr"]);
    expect(codeLocales(textValues(row("h.lede", "", "New")))).toEqual([]);
  });

  it("staleLocales (the toast): Spanish changed in this save, the locales not changed with it, customised or not", () => {
    const base = textValues(row("h.lede", "Vieja", "Old", "Ancienne"));
    expect(staleLocales(textValues(row("h.lede", "Nueva", "Old", "Ancienne")), base)).toEqual(["en", "fr"]);
    expect(staleLocales(textValues(row("h.lede", "Nueva", "New", "Ancienne")), base)).toEqual(["fr"]);
    expect(staleLocales(textValues(row("h.lede", "Nueva", "New", "Nouvelle")), base)).toEqual([]);
    expect(staleLocales(textValues(row("h.lede", "Vieja", "New", "Ancienne")), base)).toEqual([]);
    expect(staleLocales(textValues(row("h.lede", "", "Old", "Ancienne")), base)).toEqual([]);
  });

  it("textErrorText: no placeholder is required, and it says which one is wrong", () => {
    expect(textErrorText("Cocinamos", dictionaries.es["m.title"])).toBe("Revisá este texto.");
    expect(textErrorText("{x} años", "Bajada sin llaves")).toBe("Sacá las llaves { }: en la web se verían tal cual.");
    expect(textErrorText("{n} {x}", dictionaries.es["m.title"])).toBe("Sacá las llaves { }: en la web se verían tal cual.");
    expect(textErrorText("{n} {n}", dictionaries.es["m.title"])).toBe("Poné {n} una sola vez.");
    expect(textErrorText("{Nuestra especialidad, el cordero}", dictionaries.es["m.title"])).toBe("Sacá las llaves { }: en la web se verían tal cual.");
    expect(textErrorText("Nuestra {especialidad}", dictionaries.es["h.lede"])).toBe("Sacá las llaves { }: en la web se verían tal cual.");
    expect(textErrorText("Con *cursiva*", dictionaries.es["h.lede"])).toBe("Este texto no lleva cursiva: sacá los asteriscos.");
    expect(textErrorText("Cocina *lenta", dictionaries.es["d1.t"])).toBe("Falta cerrar la cursiva: los asteriscos van de a pares.");
    expect(textErrorText("[texto]", dictionaries.es["h.lede"])).toBe("Sacá los corchetes: en la web se ven como borrador.");
    expect(textErrorText("Una demo", dictionaries.es["h.lede"])).toBe("Sacá «demo»: en la web se ve como borrador.");
    expect(textErrorText("x".repeat(17), dictionaries.es["h.k1"], 16)).toBe("Hasta 16 letras.");
  });
});
