// Configurable languages (AD-9, spec "Idiomas configurables"): the spec's I/O matrix. Eight built-in locales, Config
// `idiomas` switches them on and off, Spanish is always on; a switched-off home answers 404, bookings keep their language.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { dictionaries } from "@/content/dictionaries";
import { buildConfig, configValueToStore, enabledLocales } from "@/features/config/service";
import { DEFAULT_CONFIG } from "@/features/config/types";
import { DISH_SCHEMA, emptyValues, missingTranslations, zodOf } from "@/features/content/schema";
import { parseBookings, SHEETS } from "@/adapters/sheets/parsers";
import { panelMessage } from "@/features/bookings/whatsapp";
import { bookingPath } from "@/features/bookings/link";
import { template } from "@/features/notices/templates";
import { translateMissing } from "@/features/translate/service";
import type { Translator } from "@/features/translate/port";
import { buildMenu } from "@/features/menu/service";
import { textOverrides, validTextValues } from "@/features/texts/service";
import { textErrorText } from "@/features/texts/schema";
import { DEFAULT_ENABLED, LOCALES, languageList, parseLocaleList } from "./i18n";
import { buildMetadata, localeAlternates } from "./metadata";
import { structuredData } from "./structuredData";
import type { SiteData } from "./site-data";
import * as log from "./log";

vi.mock("@/app/actions", () => ({ book: async () => ({}) }));
const enabled = vi.hoisted(() => ({ locales: ["es", "en", "fr"] as string[] }));
vi.mock("@/lib/locales", () => ({ loadEnabledLocales: async () => enabled.locales }));
vi.mock("@/lib/fonts", () => ({ fontVariables: "f" }));
vi.mock("@/lib/intro", () => ({ scriptIntro: "" }));

const { Site } = await import("@/components/Site");
const { default: sitemap } = await import("@/app/sitemap");
const { factKey } = await import("@/components/Place");
const { Root } = await import("@/components/Root");
const { LanguageSwitcher } = await import("@/components/LanguageSwitcher");

const ALL = [...LOCALES];

describe("Config idiomas", () => {
  it("missing or empty: es, en, fr (the site as it was)", () => {
    expect(buildConfig([]).idiomas).toEqual(["es", "en", "fr"]);
    expect(buildConfig([{ clave: "idiomas", valor: "" }]).idiomas).toEqual(["es", "en", "fr"]);
    expect(DEFAULT_CONFIG.idiomas).toEqual(DEFAULT_ENABLED);
  });

  it("switching German on: es, en, fr, de", () => {
    expect(enabledLocales(buildConfig([{ clave: "idiomas", valor: "es,en,fr,de" }]))).toEqual(["es", "en", "fr", "de"]);
  });

  it("French off: es, en", () => {
    expect(buildConfig([{ clave: "idiomas", valor: "es,en" }]).idiomas).toEqual(["es", "en"]);
  });

  it("invalid value `es,xx,EN`: es, en; xx ignored and logged", () => {
    const spy = vi.spyOn(log, "log");
    expect(buildConfig([{ clave: "idiomas", valor: "es,xx,EN" }]).idiomas).toEqual(["es", "en"]);
    expect(spy).toHaveBeenCalledWith({ event: "config_unknown_locales", unknown: ["xx"] });
    spy.mockRestore();
  });

  it("Spanish is always on and first, whatever is written; the order is the code's", () => {
    expect(parseLocaleList("he, de").locales).toEqual(["es", "de", "he"]);
    expect(parseLocaleList("xx").locales).toEqual(["es"]);
    expect(configValueToStore("idiomas", " DE, es ,en")).toBe("es,en,de");
  });

  it("the horario_atencion of every locale is a Config key", () => {
    for (const l of ALL) expect(buildConfig([{ clave: `horario_atencion_${l}`, valor: "x" }])[`horario_atencion_${l}`]).toBe("x");
  });
});

describe("language names (`{idiomas}` in the copy)", () => {
  it("in each page's language, from Intl", () => {
    expect(languageList(DEFAULT_ENABLED, "es")).toBe("español, inglés y francés");
    expect(languageList(DEFAULT_ENABLED, "en")).toBe("Spanish, English and French");
    expect(languageList(["es", "de"], "de")).toBe("Spanisch und Deutsch");
  });

  it("the default copy reads as before the change", () => {
    const html = renderToStaticMarkup(createElement(Site, { locale: "es", data: site(DEFAULT_ENABLED) }));
    expect(html).toContain("Nuestra carta, en español, inglés y francés.");
    expect(html).toContain("idiomas en la carta: español, inglés y francés");
    expect(html).not.toContain("{idiomas}");
  });
});

const site = (locales: readonly string[]): SiteData => ({
  menu: [{ id: "s", name: "Platos", veggie: false, dishes: [{ id: "p", name: "Trucha", subtitle: "Trout", price: 60000, veggie: false }] }],
  featured: null,
  config: { ...DEFAULT_CONFIG, whatsapp: "5492962000000" },
  availability: null,
  bookingsEnabled: false,
  texts: {},
  locales: locales as SiteData["locales"],
});

describe("`{idiomas}`: optional, and the count agrees with it", () => {
  it("an owner text saved before {idiomas} existed (Textos) still shows and still validates; twice is rejected", () => {
    expect(textOverrides([{ key: "c.p", es: "Nuestra carta, en tres idiomas.", en: "", fr: "", de: "", pt: "", zh: "", ru: "", he: "" }])).toEqual({ es: { "c.p": "Nuestra carta, en tres idiomas." } });
    const none = Object.fromEntries(LOCALES.map((l) => [`texto_${l}`, ""]));
    expect(validTextValues("fa.2", { ...none, texto_es: "idiomas en la carta" }).ok).toBe(true);
    expect(validTextValues("fa.2", { ...none, texto_es: "idiomas: {idiomas}" }).ok).toBe(true);
    expect(validTextValues("fa.2", { ...none, texto_es: "{idiomas} y {idiomas}" }).ok).toBe(false);
    expect(textErrorText("{idiomas} y {idiomas}", dictionaries.es["fa.2"])).toBe("Poné {idiomas} una sola vez.");
    // Other placeholders stay required.
    expect(validTextValues("m.title", { ...none, texto_es: "Cocinamos hace años" }).ok).toBe(false);
  });

  it("the count of languages agrees with its words (Intl.PluralRules): 1 idioma, 3 idiomas; Russian 1 / 3 / 5", () => {
    expect(factKey(1, "es")).toBe("fa.2.one");
    expect(factKey(3, "es")).toBe("fa.2");
    expect(factKey(3, "ru")).toBe("fa.2.few");
    expect(factKey(5, "ru")).toBe("fa.2.many");
    expect(factKey(8, "zh")).toBe("fa.2");
    const html = renderToStaticMarkup(createElement(Site, { locale: "es", data: site(["es"]) }));
    expect(html).toMatch(/<b>1<\/b><p>idioma en la carta: español<\/p>/);
    const ru = renderToStaticMarkup(createElement(Site, { locale: "ru", data: site(["es", "en", "ru"]) }));
    expect(ru).toContain("языка в меню");
  });

  it("the meta description names no languages and stays under 200 characters in every locale", () => {
    for (const l of LOCALES) {
      expect(dictionaries[l]["meta.description"], l).not.toContain("{idiomas}");
      expect(dictionaries[l]["meta.description"].length, l).toBeLessThan(200);
    }
  });
});

describe("the site with more languages", () => {
  it("up to three: the ES EN FR pill, as always", () => {
    const html = renderToStaticMarkup(createElement(LanguageSwitcher, { locale: "es", label: "Idioma", locales: DEFAULT_ENABLED, variant: "menu" }));
    expect(html).toContain('<nav class="lang" aria-label="Idioma">');
    expect(html).toContain(">EN</a>");
  });

  it("eight: a drop-down in the top bar and the languages' own names elsewhere", () => {
    const html = renderToStaticMarkup(createElement(Site, { locale: "de", data: site(ALL) }));
    expect(html).toContain('<details class="lang lang-menu">');
    expect(html).toContain('class="lang lang-names"');
    for (const name of ["Deutsch", "中文", "Русский", "עברית", "Português"]) expect(html).toContain(name);
    expect(html).toContain('hrefLang="pt-BR"');
    // The facts count the enabled languages.
    expect(html).toMatch(/<b>8<\/b>/);
    expect(html).toContain(dictionaries.de["h.lede"]);
  });

  it("a switched-off language isn't offered", () => {
    const html = renderToStaticMarkup(createElement(Site, { locale: "es", data: site(["es", "en"]) }));
    expect(html).not.toContain('href="/fr"');
    expect(html).not.toContain('href="/de"');
  });

  it("Hebrew: <html lang=he dir=rtl>; the others ltr, with their BCP 47 tag", () => {
    expect(renderToStaticMarkup(Root({ locale: "he", children: null }))).toContain('<html lang="he" dir="rtl"');
    expect(renderToStaticMarkup(Root({ locale: "zh", children: null }))).toContain('<html lang="zh-Hans" dir="ltr"');
    expect(renderToStaticMarkup(Root({ locale: "pt", children: null }))).toContain('<html lang="pt-BR" dir="ltr"');
  });

  it("hreflang, Open Graph and JSON-LD: only the enabled languages", () => {
    expect(localeAlternates(["es", "en", "de"])).toEqual({ es: "/", en: "/en", de: "/de", "x-default": "/" });
    const m = buildMetadata("de", ["es", "en", "de"]);
    expect(m.alternates?.languages).toEqual({ es: "/", en: "/en", de: "/de", "x-default": "/" });
    expect(m.openGraph).toMatchObject({ locale: "de_DE", alternateLocale: ["es_AR", "en_GB"] });
    // The description doesn't list languages (short and natural in each one).
    expect(String(m.description)).toContain("in Ihrer Sprache");
    const graph = structuredData("de", site(["es", "en", "de"]))["@graph"];
    expect(graph[1]).toMatchObject({ inLanguage: ["es", "en", "de"] });
  });

  it("sitemap with idiomas = es,en: exactly / and /en, each with hreflang to both", async () => {
    enabled.locales = ["es", "en"];
    const urls = await sitemap();
    expect(urls.map((u) => new URL(u.url).pathname)).toEqual(["/", "/en"]);
    expect(Object.keys(urls[0].alternates?.languages ?? {})).toEqual(["es", "en", "x-default"]);
  });

  it("the Spanish page with French off: no French name under a dish", () => {
    const menu = { sections: [{ id: "s", order: 1, name: { es: "Platos" }, visible: true }], dishes: [{ id: "trucha", sectionId: "s", order: 1, name: { es: "Trucha", en: "Trout", fr: "Truite" }, price: 1, veggie: false, visible: true }] };
    expect(buildMenu(menu, "es", ["es", "en"])[0].dishes[0].subtitle).toBe("Trout");
    expect(buildMenu(menu, "es", ["es", "en", "fr"])[0].dishes[0].subtitle).toBe("Trout · Truite");
  });

  it("a dish without its own translation shows the Spanish name (ruso on, nombre_ru empty)", () => {
    const menu = { sections: [{ id: "s", order: 1, name: { es: "Platos", ru: "Блюда" }, visible: true }], dishes: [{ id: "locro", sectionId: "s", order: 1, name: { es: "Locro", en: "Locro stew" }, price: 1, veggie: false, visible: true }] };
    const [s] = buildMenu(menu, "ru", ALL);
    expect(s.name).toBe("Блюда");
    expect(s.dishes[0].name).toBe("Locro");
    // The Spanish page keeps the printed menu's languages under the name, never seven.
    expect(buildMenu(menu, "es", ALL)[0].dishes[0].subtitle).toBe("Locro stew");
  });
});

describe("bookings in a language that's switched off (German off, booking idioma=de)", () => {
  const booking = { id: "01JDQ8Z6V3X9K2M4N5P6Q7R8S9", name: "Anna", date: "2026-11-27", time: "19:00", partySize: 2, locale: "de" as const };

  it("Reservas.idioma accepts the eight locales", () => {
    const header = [...SHEETS.Reservas];
    const row = header.map((c) => ({ id: booking.id, fecha: "2026-11-27", hora: "19:00", personas: 2, nombre: "Anna", telefono: "+4915123456789", email: "a@b.de", idioma: "he", estado: "confirmada", origen: "web", mesa_id: "1", compartida: false, forzada: false })[c as "id"] ?? "");
    expect(parseBookings([header, row]).rows[0].locale).toBe("he");
  });

  it("WhatsApp from the panel in the booking's language: German and Hebrew", () => {
    expect(panelMessage("recordatorio", booking, 15)).toBe(
      "Hallo Anna, wir möchten Sie an Ihren Tisch im El Muro erinnern: für 2 Personen, am Freitag, 27. November um 19:00 Uhr. Falls Sie nicht kommen können, geben Sie uns bitte hier Bescheid.",
    );
    const he = panelMessage("confirmacion", { ...booking, locale: "he" }, 15);
    expect(he).toContain("ביום שישי, 27 בנובמבר בשעה 19:00");
    expect(he).toContain("נשמור את השולחן 15 דקות");
  });

  it("mail and WhatsApp still in German, with the German booking page", () => {
    const m = template("confirmacion", { ...booking, grace: 15, shared: false, bookingLink: "https://x/de/reserva/1", linkWhatsapp: "https://wa.me/1", mapLink: "https://maps" });
    expect(m.subject).toContain("Ihr Tisch im El Muro");
    expect(panelMessage("recordatorio", booking, 15)).toContain("Anna");
    expect(panelMessage("recordatorio", booking, 15)).toContain("19:00");
    expect(bookingPath(booking, "secret")).toMatch(/^\/de\/reserva\//);
  });
});

describe("panel: only the enabled languages", () => {
  it("'falta' marks and translation targets ignore switched-off languages", async () => {
    const values = { ...emptyValues(DISH_SCHEMA), nombre_es: "Locro", nombre_en: "Locro stew", precio: 1, seccion_id: "s" };
    expect(missingTranslations(DISH_SCHEMA, values, ["es", "en", "de"])).toEqual(["de"]);
    const asked: string[][] = [];
    const translator: Translator = {
      translate: async (r) => {
        asked.push(r.targets);
        return { ok: true, data: Object.fromEntries(r.fields.flatMap((f) => f.targets.map((l) => [`${f.column}_${l}`, `${f.es} (${l})`]))) };
      },
    };
    const r = await translateMissing(DISH_SCHEMA, values, translator, undefined, ["es", "en", "de", "zh"]);
    expect(asked).toEqual([["de", "zh"]]);
    expect(r.ok && Object.keys(r.data.values).sort()).toEqual(["nombre_de", "nombre_zh"]);
  });

  it("a form without the newer columns (built before them) still validates; they're simply not written", () => {
    const v = zodOf(DISH_SCHEMA).safeParse({ nombre_es: "Locro", nombre_en: "", nombre_fr: "", descripcion_es: "", descripcion_en: "", descripcion_fr: "", precio: 1, seccion_id: "s", foto: "", veggie: false, visible: true });
    expect(v.success).toBe(true);
    expect(v.success && "nombre_de" in v.data).toBe(false);
  });
});
