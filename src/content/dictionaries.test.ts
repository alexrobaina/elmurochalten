import { describe, expect, it } from "vitest";
import { dictionaries, localize, translator } from "./dictionaries";
import { images } from "./images";
import { TEXT_GROUPS } from "./editable-texts";
import { LOCALES } from "@/lib/i18n";
import generated from "./images.generated.json";

describe("dictionary", () => {
  it("the eight locales have the same keys, no empty texts", () => {
    const keys = Object.keys(dictionaries.es).sort();
    expect(Object.keys(dictionaries).sort()).toEqual([...LOCALES].sort());
    for (const locale of LOCALES) expect(Object.keys(dictionaries[locale]).sort(), locale).toEqual(keys);
    for (const d of Object.values(dictionaries)) for (const v of Object.values(d)) expect(v.trim()).not.toBe("");
  });

  it("the {…} placeholders match across locales", () => {
    const marks = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    for (const k of Object.keys(dictionaries.es) as (keyof typeof dictionaries.es)[]) {
      for (const locale of LOCALES) expect(marks(dictionaries[locale][k]), `${locale} ${k}`).toBe(marks(dictionaries.es[k]));
    }
  });

  it("the *italics* spans match across locales (the site draws them in fixed places)", () => {
    const stars = (s: string) => (s.match(/\*/g) ?? []).length;
    for (const k of Object.keys(dictionaries.es) as (keyof typeof dictionaries.es)[]) {
      for (const locale of LOCALES) expect(stars(dictionaries[locale][k]), `${locale} ${k}`).toBe(stars(dictionaries.es[k]));
    }
  });

  it("editable texts with a length limit fit it in every locale", () => {
    for (const group of TEXT_GROUPS)
      for (const { key, max } of group.keys)
        if (max) for (const locale of LOCALES) expect(dictionaries[locale][key].length, `${locale} ${key}`).toBeLessThanOrEqual(max);
  });

  it("replaces variables", () => {
    expect(localize("es", "w.grupo", { max: 8 })).toBe("¿Son más de 8? Escribinos por WhatsApp");
  });

  it("overrides (Textos tab): win in their own locale only; empty or missing falls back to the code text", () => {
    const overrides = { es: { "h.lede": "Nueva bajada", "c.t": "" }, fr: { "h.v2": "Depuis {n} saisons" } };
    expect(localize("es", "h.lede", undefined, overrides)).toBe("Nueva bajada");
    expect(localize("en", "h.lede", undefined, overrides)).toBe(dictionaries.en["h.lede"]);
    expect(localize("fr", "h.lede", undefined, overrides)).toBe(dictionaries.fr["h.lede"]);
    expect(localize("es", "c.t", undefined, overrides)).toBe(dictionaries.es["c.t"]);
    expect(localize("fr", "h.v2", { n: 12 }, overrides)).toBe("Depuis 12 saisons");
    expect(translator("es", overrides)("h.lede")).toBe("Nueva bajada");
    // Without overrides, as before.
    expect(translator("es")("h.lede")).toBe(dictionaries.es["h.lede"]);
    expect(localize("es", "h.lede", undefined, {})).toBe(dictionaries.es["h.lede"]);
  });
});

describe("photo manifest", () => {
  it("every photo has an origin and generated variants", () => {
    for (const [key, img] of Object.entries(images)) {
      expect(["el-muro", "lenga", "reference"]).toContain(img.origin);
      expect((generated as Record<string, unknown>)[key], key).toBeDefined();
    }
  });
});
