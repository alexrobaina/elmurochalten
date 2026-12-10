// Textos in Sheets (AD-21, part 2) with the mocked client: rows by `clave` (re-read first), columns by header, only the
// cells that change, RAW + safeCell (AD-13, AD-14); a key with no row is appended. A missing tab is "not migrated", never
// an error that reaches the site.
import { beforeEach, describe, expect, it, vi } from "vitest";

const client = vi.hoisted(() => ({
  batchGet: vi.fn(),
  addRow: vi.fn(),
  writeCells: vi.fn(),
  rereadCells: vi.fn(),
  readRanges: vi.fn(),
  deleteRow: vi.fn(),
  addAndChange: vi.fn(),
  sheetIds: vi.fn(),
}));
const cached = vi.hoisted(() => ({ readTextSheet: vi.fn() }));
vi.mock("./client", async (original) => ({ ...(await original<typeof import("./client")>()), ...client }));
vi.mock("./cached-reads", () => ({ readPublicSheets: async () => null, readBookingSheets: async () => null, readTextSheet: cached.readTextSheet, WRITE_SHEETS: [] }));

const { textsWriter, textsRepo } = await import("./index");
const { isMissingSheet } = await import("./client");
const { forgetFallbacks } = await import("./fallback");

// Another column order; h.lede on row 3.
const header = ["texto_en", "clave", "texto_es", "texto_fr"];
const textos = [header, ["", "m.k", "Casa", ""], ["Old lede", "h.lede", "Vieja bajada", ""]];
const missingTab = Object.assign(new Error("Unable to parse range: 'Textos'"), { code: 400, status: 400 });

async function readUnderLock(values: unknown[][] = textos) {
  client.batchGet.mockResolvedValue({ Textos: values });
  client.sheetIds.mockResolvedValue({ Textos: 7 });
  const r = await textsWriter.readForWrite();
  expect(r.ok).toBe(true);
  client.batchGet.mockClear();
  return r;
}

beforeEach(() => {
  for (const f of [...Object.values(client), ...Object.values(cached)]) f.mockReset();
  forgetFallbacks();
});

describe("texts writer (Sheets)", () => {
  it("reads Textos uncached, by header", async () => {
    const r = await readUnderLock();
    expect(r.ok && r.data).toEqual([
      { key: "m.k", es: "Casa", en: "", fr: "", de: "", pt: "", zh: "", ru: "", he: "" },
      { key: "h.lede", es: "Vieja bajada", en: "Old lede", fr: "", de: "", pt: "", zh: "", ru: "", he: "" },
    ]);
  });

  it("no tab or a missing column: sheet_missing; Sheets down: service_unavailable", async () => {
    client.sheetIds.mockResolvedValue({});
    client.batchGet.mockRejectedValue(missingTab);
    expect(await textsWriter.readForWrite()).toEqual({ ok: false, error: "sheet_missing" });
    client.batchGet.mockResolvedValue({ Textos: [["clave", "texto_es"]] });
    expect(await textsWriter.readForWrite()).toEqual({ ok: false, error: "sheet_missing" });
    client.batchGet.mockRejectedValue(new Error("503"));
    expect(await textsWriter.readForWrite()).toEqual({ ok: false, error: "service_unavailable" });
  });

  it("an existing key: re-reads its clave cell and writes only the given cells, text through safeCell", async () => {
    await readUnderLock();
    client.rereadCells.mockResolvedValue(["h.lede"]);
    expect(await textsWriter.upsertRows([{ key: "h.lede", cells: { texto_es: "=nueva", texto_fr: "" } }])).toEqual({ ok: true, data: null });
    expect(client.rereadCells).toHaveBeenCalledWith("Textos", ["B3"]);
    expect(client.writeCells).toHaveBeenCalledWith("Textos", [
      { a1: "C3", value: "'=nueva" },
      { a1: "D3", value: "" },
    ]);
    expect(client.addAndChange).not.toHaveBeenCalled();
  });

  it("a new key: appended in the real column order, with no re-read", async () => {
    await readUnderLock();
    await textsWriter.upsertRows([{ key: "r.t", cells: { texto_es: "Tu mesa" } }]);
    expect(client.rereadCells).not.toHaveBeenCalled();
    expect(client.addAndChange).toHaveBeenCalledWith("Textos", [["", "r.t", "Tu mesa", ""]], []);
    expect(client.writeCells).not.toHaveBeenCalled();
  });

  it("row moved meanwhile: located again by the clave column", async () => {
    await readUnderLock();
    client.rereadCells.mockResolvedValue(["m.k"]);
    client.readRanges.mockResolvedValue([[["clave"], ["nueva"], ["m.k"], ["h.lede"]]]);
    await textsWriter.upsertRows([{ key: "h.lede", cells: { texto_en: "New" } }]);
    expect(client.readRanges).toHaveBeenCalledWith(["'Textos'!B:B"]);
    expect(client.writeCells).toHaveBeenCalledWith("Textos", [{ a1: "A4", value: "New" }]);
  });

  it("a Textos tab without the newer locales' columns: empty cells skipped, a German text is sheet_missing (never dropped)", async () => {
    await readUnderLock();
    expect(await textsWriter.upsertRows([{ key: "r.t", cells: { texto_es: "Tu mesa", texto_de: "", texto_he: "" } }])).toEqual({ ok: true, data: null });
    expect(client.addAndChange).toHaveBeenCalledWith("Textos", [["", "r.t", "Tu mesa", ""]], []);
    client.addAndChange.mockClear();
    expect(await textsWriter.upsertRows([{ key: "r.t", cells: { texto_es: "Tu mesa", texto_de: "Ihr Tisch" } }])).toEqual({ ok: false, error: "sheet_missing" });
    expect(client.addAndChange).not.toHaveBeenCalled();
    expect(client.writeCells).not.toHaveBeenCalled();
  });

  it("write fails: service_unavailable", async () => {
    await readUnderLock();
    client.rereadCells.mockResolvedValue(["h.lede"]);
    client.writeCells.mockRejectedValue(new Error("timeout"));
    expect(await textsWriter.upsertRows([{ key: "h.lede", cells: { texto_es: "x" } }])).toEqual({ ok: false, error: "service_unavailable" });
  });
});

describe("texts repo (display read)", () => {
  it("rows from the cached read", async () => {
    cached.readTextSheet.mockResolvedValue({ values: textos });
    expect(await textsRepo.readTexts()).toMatchObject({ ok: true, data: [{ key: "m.k" }, { key: "h.lede" }] });
  });

  it("no tab: sheet_missing; read throwing with no previous data: service_unavailable, never throws", async () => {
    cached.readTextSheet.mockResolvedValue({ missing: true });
    expect(await textsRepo.readTexts()).toEqual({ ok: false, error: "sheet_missing" });
    forgetFallbacks();
    cached.readTextSheet.mockRejectedValue(new Error("503"));
    expect(await textsRepo.readTexts()).toEqual({ ok: false, error: "service_unavailable" });
    cached.readTextSheet.mockResolvedValue(null);
    expect(await textsRepo.readTexts()).toEqual({ ok: false, error: "service_unavailable" });
  });

  it("read throwing after a good one: the last good read", async () => {
    cached.readTextSheet.mockResolvedValue({ values: textos });
    await textsRepo.readTexts();
    cached.readTextSheet.mockRejectedValue(new Error("503"));
    expect(await textsRepo.readTexts()).toMatchObject({ ok: true, data: [{ key: "m.k" }, { key: "h.lede" }] });
  });

  it("isMissingSheet: only Sheets' 400 for an unknown range", () => {
    expect(isMissingSheet(missingTab)).toBe(true);
    expect(isMissingSheet(Object.assign(new Error("Unable to parse range: 'Textos'"), { status: 503 }))).toBe(false);
    expect(isMissingSheet(Object.assign(new Error("Quota exceeded"), { code: 400 }))).toBe(false);
    expect(isMissingSheet(null)).toBe(false);
  });
});
