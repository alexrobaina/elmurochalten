// The texts editor (AD-21, part 2) over the local adapter (the Textos tab's shape, in memory) and the in-memory lock: the
// spec's I/O matrix. What the site shows comes from the same read and overrides the public pages use.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { localSheet, resetLocal, textsRepo, textsWriter } from "@/adapters/local";
import { memoryLock } from "@/adapters/lock/memory";
import { SHEETS } from "@/adapters/sheets/parsers";
import { dictionaries, localize } from "@/content/dictionaries";
import { lockKey } from "@/features/bookings/lock";
import type { Values } from "@/features/content/schema";
import { saveText, type TextsEditorDeps } from "./editor";
import type { TextsWriter } from "./port";
import { textOverrides, textValues } from "./service";

const deps = (over: Partial<TextsEditorDeps> = {}): TextsEditorDeps => ({ lock: memoryLock(), environment: "test", writer: textsWriter, lockWaitMs: 100, ...over });
const values = (es = "", en = "", fr = ""): Values => ({ texto_es: es, texto_en: en, texto_fr: fr });

/** What the site shows for a key in a locale, from the same read as the pages. */
async function site(locale: "es" | "en" | "fr", key: "h.lede" | "m.title", vars?: Record<string, number>) {
  const r = await textsRepo.readTexts();
  return localize(locale, key, vars, r.ok ? textOverrides(r.data) : {});
}

async function base(key: string): Promise<Values> {
  const r = await textsRepo.readTexts();
  return textValues(r.ok ? r.data.find((row) => row.key === key) : undefined);
}

beforeEach(() => resetLocal());

describe("texts editor", () => {
  it("edit h.lede in Spanish only: a row with texto_es; /es shows it, /en and /fr the code text", async () => {
    const r = await saveText("h.lede", values("Cocina de montaña, todo el día."), values(), deps());
    expect(r).toEqual({ ok: true, data: { key: "h.lede", changed: ["texto_es"] } });
    expect(localSheet("Textos")).toEqual([[...SHEETS.Textos], ["h.lede", "Cocina de montaña, todo el día.", "", "", "", "", "", "", ""]]);
    expect(await site("es", "h.lede")).toBe("Cocina de montaña, todo el día.");
    expect(await site("en", "h.lede")).toBe(dictionaries.en["h.lede"]);
    expect(await site("fr", "h.lede")).toBe(dictionaries.fr["h.lede"]);
  });

  it("back to the original: emptying the three fields leaves empty cells and the site shows the code text", async () => {
    await saveText("h.lede", values("A", "B", "C"), values(), deps());
    const r = await saveText("h.lede", values(), await base("h.lede"), deps());
    expect(r).toEqual({ ok: true, data: { key: "h.lede", changed: ["texto_es", "texto_en", "texto_fr"] } });
    expect(localSheet("Textos")[1]).toEqual(["h.lede", "", "", "", "", "", "", "", ""]);
    for (const l of ["es", "en", "fr"] as const) expect(await site(l, "h.lede")).toBe(dictionaries[l]["h.lede"]);
  });

  it("placeholders are kept: the site fills {n}", async () => {
    await saveText("m.title", values("Hace {n} temporadas que cocinamos acá."), values(), deps());
    expect(await site("es", "m.title", { n: 12 })).toBe("Hace 12 temporadas que cocinamos acá.");
  });

  it("concurrent edit: only the columns changed against base are written", async () => {
    const opened = await base("h.lede");
    // Meanwhile someone writes the English one in the spreadsheet.
    resetLocal({ Textos: [[...SHEETS.Textos], ["h.lede", "", "Edited in the sheet", ""]] });
    const r = await saveText("h.lede", { ...opened, texto_es: "Nueva" }, opened, deps());
    expect(r).toEqual({ ok: true, data: { key: "h.lede", changed: ["texto_es"] } });
    expect(localSheet("Textos")[1]).toEqual(["h.lede", "Nueva", "Edited in the sheet", ""]);
  });

  it("a row in another column order: written by header", async () => {
    resetLocal({ Textos: [["texto_fr", "clave", "texto_en", "texto_es"], ["", "m.k", "", "Casa"]] });
    await saveText("m.k", values("Casa", "", "Maison"), await base("m.k"), deps());
    expect(localSheet("Textos")[1]).toEqual(["Maison", "m.k", "", "Casa"]);
  });

  it("free text starting with = + - @ goes through safeCell and reads back without the quote", async () => {
    await saveText("h.lede", values("-picante"), values(), deps());
    expect(localSheet("Textos")[1][1]).toBe("'-picante");
    expect(await site("es", "h.lede")).toBe("-picante");
  });

  it("nothing changed: no write", async () => {
    const writer: TextsWriter = { ...textsWriter, upsertRows: vi.fn(textsWriter.upsertRows) };
    expect(await saveText("h.lede", values(), values(), deps({ writer }))).toEqual({ ok: true, data: { key: "h.lede", changed: [] } });
    expect(writer.upsertRows).not.toHaveBeenCalled();
  });

  it("no Textos tab: service_unavailable and the site keeps the code texts", async () => {
    resetLocal({ Textos: null });
    expect(await saveText("h.lede", values("Nueva"), values(), deps())).toEqual({ ok: false, error: "service_unavailable" });
    expect(await textsRepo.readTexts()).toEqual({ ok: false, error: "sheet_missing" });
    expect(await site("es", "h.lede")).toBe(dictionaries.es["h.lede"]);
  });

  it("a tab missing a column counts as not migrated", async () => {
    resetLocal({ Textos: [["clave", "texto_es"]] });
    expect(await textsRepo.readTexts()).toEqual({ ok: false, error: "sheet_missing" });
    expect(await saveText("h.lede", values("Nueva"), values(), deps())).toEqual({ ok: false, error: "service_unavailable" });
  });

  it("a tab without the newer locales' columns: Spanish saves; a German text is sheet_missing, nothing written", async () => {
    resetLocal({ Textos: [["clave", "texto_es", "texto_en", "texto_fr"]] });
    const all = { ...values("Nueva"), texto_de: "", texto_he: "" };
    expect(await saveText("h.lede", all, values(), deps())).toEqual({ ok: true, data: { key: "h.lede", changed: ["texto_es"] } });
    expect(await saveText("m.k", { ...all, texto_de: "Haus" }, values(), deps())).toEqual({ ok: false, error: "sheet_missing" });
    expect(localSheet("Textos")).toEqual([["clave", "texto_es", "texto_en", "texto_fr"], ["h.lede", "Nueva", "", ""]]);
  });

  it("a non-editable key: invalid_data, nothing read or written", async () => {
    const writer: TextsWriter = { readForWrite: vi.fn(textsWriter.readForWrite), upsertRows: vi.fn(textsWriter.upsertRows) };
    expect(await saveText("w.grupo", values("x {max}"), values(), deps({ writer }))).toEqual({ ok: false, error: "invalid_data" });
    expect(writer.readForWrite).not.toHaveBeenCalled();
  });

  it("its own lock, lock:<env>:textos: busy → busy_retry; the carta lock doesn't block it", async () => {
    const d = deps();
    await d.lock.acquire(lockKey("test", "carta"), 10_000);
    expect(await saveText("h.lede", values("A"), values(), d)).toMatchObject({ ok: true });
    await d.lock.acquire(lockKey("test", "textos"), 10_000);
    expect(await saveText("h.lede", values("B"), await base("h.lede"), d)).toEqual({ ok: false, error: "busy_retry" });
  });

  it("writer down or throwing: service_unavailable", async () => {
    const down: TextsWriter = { ...textsWriter, upsertRows: async () => ({ ok: false, error: "service_unavailable" }) };
    expect(await saveText("h.lede", values("A"), values(), deps({ writer: down }))).toEqual({ ok: false, error: "service_unavailable" });
    const throws: TextsWriter = { ...textsWriter, readForWrite: async () => Promise.reject(new Error("boom")) };
    expect(await saveText("h.lede", values("A"), values(), deps({ writer: throws }))).toEqual({ ok: false, error: "service_unavailable" });
  });
});
