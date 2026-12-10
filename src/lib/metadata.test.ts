import { describe, expect, it } from "vitest";
import { buildMetadata, bookingMetadata } from "./metadata";
import { structuredData } from "./structuredData";
import { DEFAULT_CONFIG } from "@/features/config/types";
import type { SiteData } from "./site-data";

describe("metadata per locale", () => {
  it("canonical and hreflang to the three locales", () => {
    for (const [locale, path] of [["es", "/"], ["en", "/en"], ["fr", "/fr"]] as const) {
      const m = buildMetadata(locale);
      expect(m.alternates?.canonical).toBe(path);
      expect(m.alternates?.languages).toEqual({ es: "/", en: "/en", fr: "/fr", "x-default": "/" });
      expect(m.openGraph).toMatchObject({ url: path });
    }
    expect(String(buildMetadata("fr").title)).toContain("Auberge gourmande");
  });
});

describe("JSON-LD Restaurant", () => {
  const data: SiteData = {
    menu: [{ id: "s", name: "Plats", veggie: false, dishes: [{ id: "p", name: "Truite", subtitle: "Trucha", price: 60000, veggie: false }] }],
    featured: null,
    config: { ...DEFAULT_CONFIG, whatsapp: "5492962000000" },
    availability: { 2: { largeGroup: false, days: [{ date: "2026-11-27", status: "free", times: [{ time: "19:00", status: "free", shared: false }] }] } },
    bookingsEnabled: true,
    texts: {},
    locales: ["es", "en", "fr"],
  };

  it("includes the menu (hasMenu) with prices in ARS and doesn't make up opening hours", () => {
    const g = structuredData("fr", data)["@graph"][0] as unknown as {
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

  it("the menu name is the one edited from the panel (Textos), like the page's", () => {
    const g = structuredData("fr", { ...data, texts: { fr: { "c.t": "Notre *carte*" } } })["@graph"][0] as unknown as { hasMenu: { name: string } };
    expect(g.hasMenu.name).toBe("Notre carte");
  });

  it("without a menu it doesn't make one up", () => {
    const g = structuredData("es", { ...data, menu: null })["@graph"][0] as Record<string, unknown>;
    expect(g.hasMenu).toBeUndefined();
  });
});

describe("booking page", () => {
  it("isn't indexed or followed and doesn't send the signed link as referrer", () => {
    const m = bookingMetadata("es");
    expect(m.robots).toEqual({ index: false, follow: false });
    expect(m.referrer).toBe("no-referrer");
    expect(m.title).toBe("Tu reserva · El Muro");
  });
});
