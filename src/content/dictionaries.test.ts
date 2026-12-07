import { describe, expect, it } from "vitest";
import { dictionaries, localize } from "./dictionaries";
import { images } from "./images";
import generated from "./images.generated.json";

describe("dictionary", () => {
  it("the three locales have the same keys, no empty texts", () => {
    const keys = Object.keys(dictionaries.es).sort();
    for (const locale of ["en", "fr"] as const) expect(Object.keys(dictionaries[locale]).sort()).toEqual(keys);
    for (const d of Object.values(dictionaries)) for (const v of Object.values(d)) expect(v.trim()).not.toBe("");
  });

  it("the {…} placeholders match across locales", () => {
    const marks = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    for (const k of Object.keys(dictionaries.es) as (keyof typeof dictionaries.es)[]) {
      expect(marks(dictionaries.en[k]), k).toBe(marks(dictionaries.es[k]));
      expect(marks(dictionaries.fr[k]), k).toBe(marks(dictionaries.es[k]));
    }
  });

  it("replaces variables", () => {
    expect(localize("es", "w.grupo", { max: 8 })).toBe("¿Son más de 8? Escribinos por WhatsApp");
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
