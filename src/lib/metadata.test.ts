import { describe, expect, it } from "vitest";
import { buildMetadata, metadataReserva } from "./metadata";
import { structuredData } from "./structuredData";
import { CONFIG_POR_DEFECTO } from "@/features/config/types";
import type { DatosSitio } from "./site-data";

describe("metadatos por idioma", () => {
  it("canonical y hreflang a los tres idiomas", () => {
    for (const [idioma, ruta] of [["es", "/"], ["en", "/en"], ["fr", "/fr"]] as const) {
      const m = buildMetadata(idioma);
      expect(m.alternates?.canonical).toBe(ruta);
      expect(m.alternates?.languages).toEqual({ es: "/", en: "/en", fr: "/fr", "x-default": "/" });
      expect(m.openGraph).toMatchObject({ url: ruta });
    }
    expect(String(buildMetadata("fr").title)).toContain("Auberge gourmande");
  });
});

describe("JSON-LD Restaurant", () => {
  const datos: DatosSitio = {
    carta: [{ id: "s", nombre: "Plats", veggie: false, platos: [{ id: "p", nombre: "Truite", bajada: "Trucha", precio: 60000, veggie: false }] }],
    destacado: null,
    config: { ...CONFIG_POR_DEFECTO, whatsapp: "5492962000000" },
    ventana: { 2: { grupoGrande: false, dias: [{ fecha: "2026-11-27", estado: "libre", horas: [{ hora: "19:00", estado: "libre", compartida: false }] }] } },
    reservasDisponibles: true,
  };

  it("lleva la carta (hasMenu) con precios en ARS y no inventa un horario", () => {
    const g = structuredData("fr", datos)["@graph"][0] as unknown as {
      "@type": string;
      telephone: string;
      hasMenu: { inLanguage: string; hasMenuSection: { hasMenuItem: unknown[] }[] };
      openingHoursSpecification?: unknown;
    };
    expect(g["@type"]).toBe("Restaurant");
    expect(g.telephone).toBe("+5492962000000");
    expect(g.hasMenu.inLanguage).toBe("fr");
    expect(g.hasMenu.hasMenuSection[0].hasMenuItem[0]).toMatchObject({ name: "Truite", offers: { price: 60000, priceCurrency: "ARS" } });
    expect(g.openingHoursSpecification).toBeUndefined();
  });

  it("sin carta no inventa un menú", () => {
    const g = structuredData("es", { ...datos, carta: null })["@graph"][0] as Record<string, unknown>;
    expect(g.hasMenu).toBeUndefined();
  });
});

describe("página de la reserva", () => {
  it("no se indexa, no se sigue y no manda el link firmado como referrer", () => {
    const m = metadataReserva("es");
    expect(m.robots).toEqual({ index: false, follow: false });
    expect(m.referrer).toBe("no-referrer");
    expect(m.title).toBe("Tu reserva · El Muro");
  });
});
