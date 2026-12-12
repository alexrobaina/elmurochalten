// The site with texts saved from the panel (Textos, AD-21): an override shows in its own locale; the others keep the code
// text. Rendered like the page, with the data a page would get.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { dictionaries } from "@/content/dictionaries";
import { DEFAULT_CONFIG } from "@/features/config/types";
import type { SiteData } from "@/lib/site-data";

// The booking server action (next/headers, the container): not needed to render without the widget.
vi.mock("@/app/actions", () => ({ book: async () => ({}) }));

const { Site } = await import("./Site");

const data: SiteData = {
  menu: [{ id: "s", name: "Platos", veggie: false, dishes: [{ id: "p", name: "Trucha", subtitle: "Trout", price: 60000, veggie: false }] }],
  featured: null,
  config: { ...DEFAULT_CONFIG, whatsapp: "5492962000000" },
  availability: null,
  bookingsEnabled: false,
  texts: { es: { "h.lede": "Cocina de montaña, todo el día.", "c.t": "Nuestra *carta*" } },
  locales: ["es", "en", "fr"],
};

describe("Site with Textos overrides", () => {
  it("an es override of h.lede shows on es; en shows the code text", () => {
    const es = renderToStaticMarkup(createElement(Site, { locale: "es", data }));
    expect(es).toContain("Cocina de montaña, todo el día.");
    expect(es).not.toContain(dictionaries.es["h.lede"]);
    // Italics where the site renders them, and the JSON-LD menu name follows the edited title.
    expect(es).toContain("Nuestra <em>carta</em>");
    expect(es).toContain('"name":"Nuestra carta"');

    const en = renderToStaticMarkup(createElement(Site, { locale: "en", data }));
    expect(en).toContain(dictionaries.en["h.lede"]);
    expect(en).not.toContain("Cocina de montaña, todo el día.");
  });

  it("no overrides: the code texts", () => {
    const html = renderToStaticMarkup(createElement(Site, { locale: "fr", data: { ...data, texts: {} } }));
    expect(html).toContain(dictionaries.fr["h.lede"].replace(/'/g, "&#x27;"));
  });
});

const { MenuPage } = await import("./MenuPage");

describe("the menu on its own page (12/12/2026)", () => {
  it("the home only invites to it: a link to the page and to each section, no dishes", () => {
    const html = renderToStaticMarkup(createElement(Site, { locale: "en", data }));
    expect(html).toContain(`href="/en/carta">${dictionaries.en["c.ver"]}`);
    expect(html).toContain('href="/en/carta#cat-s"');
    // Only the JSON-LD (structured data) still lists the dishes.
    expect(html.replace(/<script[^]*?<\/script>/g, "")).not.toContain("Trucha");
    // The place comes before the day and the menu.
    expect(html.indexOf('id="lugar"')).toBeLessThan(html.indexOf('id="dia"'));
    expect(html.indexOf('id="dia"')).toBeLessThan(html.indexOf('id="carta"'));
  });

  it("the menu page: the dishes, and every enabled language by its own name, leading to its menu page", () => {
    const html = renderToStaticMarkup(createElement(MenuPage, { locale: "es", data }));
    expect(html).toContain("Trucha");
    expect(html).toContain("<h1>Nuestra <em>carta</em></h1>");
    for (const [href, name] of [["/carta", "Español"], ["/en/carta", "English"], ["/fr/carta", "Français"]]) expect(html).toMatch(new RegExp(`href="${href}"[^>]*>${name}<`));
    expect(html).toContain('href="/#reservar"');
  });
});
