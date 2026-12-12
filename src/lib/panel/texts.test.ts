// Data for the panel's Textos screen (AD-21, part 2) over the local adapter: blocks in page order, the sheet's texts by
// column, the code texts as placeholders and the marks of the list.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/container", async () => {
  const local = await import("@/adapters/local");
  return { getRepos: async () => ({ texts: local.textsRepo, textsWriter: local.textsWriter, config: local.configRepo }), getLock: async () => null };
});

const { loadTextsEditor } = await import("./texts");
const { resetLocal } = await import("@/adapters/local");
const { SHEETS } = await import("@/adapters/sheets/parsers");
const { codeTexts } = await import("@/features/texts/service");
const { TEXT_GROUPS } = await import("@/content/editable-texts");
const { seasons } = await import("@/content/site");

const find = async (key: string) => {
  const r = await loadTextsEditor();
  if (!r.ok) throw new Error(r.error);
  return r.data.flatMap((g) => g.texts).find((t) => t.key === key)!;
};

beforeEach(() => resetLocal());

describe("loadTextsEditor", () => {
  it("no Textos tab: sheet_missing", async () => {
    resetLocal({ Textos: null });
    expect(await loadTextsEditor()).toEqual({ ok: false, error: "sheet_missing" });
  });

  it("an edited row: its values, edited, EN and FR still on the code text, the code texts as placeholders", async () => {
    resetLocal({ Textos: [[...SHEETS.Textos], ["h.lede", "Nueva", "", ""]] });
    const t = await find("h.lede");
    expect(t.values).toEqual({ texto_es: "Nueva", texto_en: "", texto_fr: "", texto_de: "", texto_pt: "", texto_zh: "", texto_ru: "", texto_he: "" });
    expect(t.edited).toBe(true);
    expect(t.stale).toEqual(["en", "fr"]);
    expect(t.code).toEqual(codeTexts("h.lede"));
    expect(t.max).toBe(600);
  });

  it("a key with no row: empty values, not edited; every block in page order", async () => {
    const t = await find("m.title");
    expect(t).toMatchObject({ values: { texto_es: "", texto_en: "", texto_fr: "" }, edited: false, stale: [] });
    // The panel never shows a placeholder (12/12/2026): the code text comes as the site shows it.
    expect(t.shown.texto_es).toBe(`Hace ${seasons} temporadas que cocinamos para quienes bajan de la montaña.`);
    expect((await find("c.p")).shown.texto_en).toBe("Our menu, in Spanish, English and French.");
    expect((await find("r.av")).shown.texto_es).toMatch(/^\d+ minutos$/);
    const r = await loadTextsEditor();
    expect(r.ok && r.data.map((g) => g.id)).toEqual(TEXT_GROUPS.map((g) => g.id));
    expect((await find("badge")).max).toBeLessThan(600);
  });
});
