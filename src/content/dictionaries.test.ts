import { describe, expect, it } from "vitest";
import { dictionaries, texto } from "./dictionaries";
import { imagenes } from "./images";
import generadas from "./images.generated.json";

describe("diccionario", () => {
  it("los tres idiomas tienen las mismas claves, sin textos vacíos", () => {
    const claves = Object.keys(dictionaries.es).sort();
    for (const idioma of ["en", "fr"] as const) expect(Object.keys(dictionaries[idioma]).sort()).toEqual(claves);
    for (const d of Object.values(dictionaries)) for (const v of Object.values(d)) expect(v.trim()).not.toBe("");
  });

  it("los marcadores {…} coinciden entre idiomas", () => {
    const marcas = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    for (const k of Object.keys(dictionaries.es) as (keyof typeof dictionaries.es)[]) {
      expect(marcas(dictionaries.en[k]), k).toBe(marcas(dictionaries.es[k]));
      expect(marcas(dictionaries.fr[k]), k).toBe(marcas(dictionaries.es[k]));
    }
  });

  it("reemplaza variables", () => {
    expect(texto("es", "w.grupo", { max: 8 })).toBe("¿Son más de 8? Escribinos por WhatsApp");
  });
});

describe("manifiesto de fotos", () => {
  it("cada foto tiene origen y variantes generadas", () => {
    for (const [clave, img] of Object.entries(imagenes)) {
      expect(["el-muro", "lenga", "referencia"]).toContain(img.origen);
      expect((generadas as Record<string, unknown>)[clave], clave).toBeDefined();
    }
  });
});
