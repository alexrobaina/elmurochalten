// "Sheets down" matrix: with no spreadsheet and no previous cache, the page renders without the menu and the widget offers WhatsApp.
// The site texts (Textos, AD-21) never take the page down: missing, down or throwing, the code texts show.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CONFIG } from "@/features/config/types";
import { fail, ok } from "@/lib/result";

type Read = () => Promise<unknown>;
const texts = vi.hoisted(() => ({ read: (async () => ({ ok: false, error: "service_unavailable" })) as Read, readTexts: () => texts.read() }));

vi.mock("./container", () => {
  const unavailable = async () => fail("service_unavailable" as const);
  return {
    getRepos: async () => ({ menu: { readMenu: unavailable }, config: { readConfig: unavailable }, schedules: { readSchedules: unavailable }, texts }),
  };
});

vi.mock("./availability", () => ({ loadAvailability: async () => null }));

const { loadSite } = await import("./site-data");

beforeEach(() => void (texts.read = async () => fail("service_unavailable")));

describe("loadSite with the spreadsheet down", () => {
  it("null menu, no featured dish, default Config, bookings unavailable and the code texts", async () => {
    expect(await loadSite("fr")).toEqual({
      menu: null,
      featured: null,
      config: DEFAULT_CONFIG,
      availability: null,
      bookingsEnabled: false,
      texts: {},
      locales: ["es", "en", "fr"],
    });
  });
});

describe("loadSite and the enabled languages (AD-9)", () => {
  it("a switched-off language's home: notFound() (404); Spanish and the default ones load", async () => {
    await expect(loadSite("de")).rejects.toThrow();
    await expect(loadSite("he")).rejects.toThrow();
    expect((await loadSite("es")).locales).toEqual(["es", "en", "fr"]);
  });
});

describe("loadSite texts", () => {
  it("the Textos rows as overrides, only editable keys", async () => {
    texts.read = async () => ok([{ key: "h.lede", es: "Nueva", en: "", fr: "Nouvelle" }, { key: "w.grupo", es: "x {max}", en: "", fr: "" }]);
    expect((await loadSite("es")).texts).toEqual({ es: { "h.lede": "Nueva" }, fr: { "h.lede": "Nouvelle" } });
  });

  it("no tab or a throwing repo: the code texts, the page still loads", async () => {
    texts.read = async () => fail("sheet_missing");
    expect((await loadSite("es")).texts).toEqual({});
    texts.read = async () => {
      throw new Error("Sheets down");
    };
    expect((await loadSite("en")).texts).toEqual({});
  });
});
