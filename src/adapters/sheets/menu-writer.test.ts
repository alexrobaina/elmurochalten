// Menu writes to Sheets (AD-21) with the mocked client: rows by `id` (re-read first), columns by header, only the cells
// that change, RAW + safeCell (AD-13, AD-14). A row moved by someone else is located again by its re-read id.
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
vi.mock("./client", async (original) => ({ ...(await original<typeof import("./client")>()), ...client }));
vi.mock("./cached-reads", () => ({ readPublicSheets: async () => null, readBookingSheets: async () => null, WRITE_SHEETS: [] }));

const { menuWriter } = await import("./index");
const { SHEETS } = await import("./parsers");

// Carta with a different column order; the goulash is on row 3 of the spreadsheet.
const header = ["nombre_es", "id", "seccion_id", "orden", "precio", "descripcion_en", "foto", "visible"];
const carta = [header, ["Sopa", "sopa", "entradas", 1, 15000, "", "", true], ["Goulash", "goulash-de-cordero", "montana", 1, 40000, "", "", true]];
const secciones = [[...SHEETS.Secciones], ["entradas", 1, "Entradas", "", "", true], ["montana", 2, "Montaña", "", "", true]];

async function readUnderLock(c: unknown[][] = carta) {
  client.batchGet.mockResolvedValue({ Secciones: secciones, Carta: c });
  const r = await menuWriter.readForWrite();
  expect(r.ok).toBe(true);
  client.batchGet.mockClear();
  return r;
}

beforeEach(() => {
  for (const f of Object.values(client)) f.mockReset();
});

describe("menu writer (Sheets)", () => {
  it("reads Secciones and Carta uncached, in one call", async () => {
    const r = await readUnderLock();
    expect(r.ok && r.data.dishes.map((d) => d.id)).toEqual(["sopa", "goulash-de-cordero"]);
  });

  it("Sheets down: service_unavailable and nothing written", async () => {
    client.batchGet.mockRejectedValue(new Error("503"));
    expect(await menuWriter.readForWrite()).toEqual({ ok: false, error: "service_unavailable" });
    expect(client.writeCells).not.toHaveBeenCalled();
  });

  it("updateRows: re-reads only the id cell and writes only the given cells, text through safeCell", async () => {
    await readUnderLock();
    client.rereadCells.mockResolvedValue(["goulash-de-cordero"]);
    const r = await menuWriter.updateRows("dish", [{ id: "goulash-de-cordero", cells: { descripcion_en: "-spicy", precio: 42000 } }]);
    expect(r).toEqual({ ok: true, data: null });
    expect(client.rereadCells).toHaveBeenCalledWith("Carta", ["B3"]);
    expect(client.writeCells).toHaveBeenCalledWith("Carta", [
      { a1: "F3", value: "'-spicy" },
      { a1: "E3", value: 42000 },
    ]);
  });

  it("row moved meanwhile: located again by its re-read id", async () => {
    await readUnderLock();
    client.rereadCells.mockResolvedValue(["sopa"]);
    // Someone inserted a row above: the goulash is now on row 4.
    client.readRanges.mockResolvedValue([[["id"], ["nueva"], ["sopa"], ["goulash-de-cordero"]]]);
    await menuWriter.updateRows("dish", [{ id: "goulash-de-cordero", cells: { precio: 1 } }]);
    expect(client.readRanges).toHaveBeenCalledWith(["'Carta'!B:B"]);
    expect(client.writeCells).toHaveBeenCalledWith("Carta", [{ a1: "E4", value: 1 }]);
  });

  it("id no longer in the sheet: not_found and nothing written", async () => {
    await readUnderLock();
    client.rereadCells.mockResolvedValue([""]);
    client.readRanges.mockResolvedValue([[["id"], ["sopa"]]]);
    expect(await menuWriter.updateRows("dish", [{ id: "goulash-de-cordero", cells: { precio: 1 } }])).toEqual({ ok: false, error: "not_found" });
    expect(client.writeCells).not.toHaveBeenCalled();
  });

  it("a column missing in the sheet: service_unavailable, nothing written", async () => {
    await readUnderLock();
    client.rereadCells.mockResolvedValue(["goulash-de-cordero"]);
    expect(await menuWriter.updateRows("dish", [{ id: "goulash-de-cordero", cells: { veggie: true } }])).toEqual({ ok: false, error: "service_unavailable" });
    expect(client.writeCells).not.toHaveBeenCalled();
  });

  it("addRow: fills the first empty template row (only checkboxes) after the data, after checking its id is empty", async () => {
    await readUnderLock([...carta, [null, null, null, null, null, null, null, false], [null, null, null, null, null, null, null, false]]);
    client.rereadCells.mockResolvedValue([""]);
    await menuWriter.addRow("dish", { id: "flan", seccion_id: "entradas", orden: 2, nombre_es: "=Flan", precio: 9000, visible: true });
    expect(client.rereadCells).toHaveBeenCalledWith("Carta", ["B4"]);
    expect(client.writeCells).toHaveBeenCalledWith(
      "Carta",
      expect.arrayContaining([
        { a1: "A4", value: "'=Flan" },
        { a1: "B4", value: "flan" },
        { a1: "D4", value: 2 },
        { a1: "H4", value: true },
      ]),
    );
    expect(client.addRow).not.toHaveBeenCalled();
  });

  it("addRow when someone already typed in that template row (its id isn't empty): service_unavailable, nothing written", async () => {
    await readUnderLock([...carta, [null, null, null, null, null, null, null, false]]);
    client.rereadCells.mockResolvedValue(["algo"]);
    expect(await menuWriter.addRow("dish", { id: "flan", seccion_id: "entradas", orden: 2, nombre_es: "Flan", precio: 9000 })).toEqual({ ok: false, error: "service_unavailable" });
    expect(client.writeCells).not.toHaveBeenCalled();
    expect(client.addRow).not.toHaveBeenCalled();
  });

  it("addRow with no template rows left: appended in the sheet's column order", async () => {
    await readUnderLock();
    await menuWriter.addRow("dish", { id: "flan", seccion_id: "entradas", orden: 2, nombre_es: "Flan", precio: 9000 });
    expect(client.addRow).toHaveBeenCalledWith("Carta", ["Flan", "flan", "entradas", 2, 9000, "", "", ""]);
  });

  it("deleteRow: re-reads the id and deletes that row", async () => {
    await readUnderLock();
    client.rereadCells.mockResolvedValue(["goulash-de-cordero"]);
    expect(await menuWriter.deleteRow("dish", "goulash-de-cordero")).toEqual({ ok: true, data: null });
    expect(client.deleteRow).toHaveBeenCalledWith("Carta", 3);
  });

  it("a spreadsheet without the newer locales' columns (not migrated, AD-9): their empty cells are skipped, a text is sheet_missing", async () => {
    await readUnderLock();
    // A new dish from the form: all eight languages' columns, the newer ones empty.
    const empty = Object.fromEntries(["de", "pt", "zh", "ru", "he"].flatMap((l) => [[`nombre_${l}`, ""], [`descripcion_${l}`, ""]]));
    expect(await menuWriter.addRow("dish", { id: "flan", seccion_id: "entradas", orden: 2, nombre_es: "Flan", precio: 9000, ...empty })).toEqual({ ok: true, data: null });
    expect(client.addRow).toHaveBeenCalledWith("Carta", ["Flan", "flan", "entradas", 2, 9000, "", "", ""]);
    expect(await menuWriter.addRow("dish", { id: "flan", seccion_id: "entradas", orden: 2, nombre_es: "Flan", precio: 9000, ...empty, nombre_de: "Karamellpudding" })).toEqual({
      ok: false,
      error: "sheet_missing",
    });
    client.rereadCells.mockResolvedValue(["goulash-de-cordero"]);
    expect(await menuWriter.updateRows("dish", [{ id: "goulash-de-cordero", cells: { precio: 1, nombre_de: "" } }])).toEqual({ ok: true, data: null });
    expect(client.writeCells).toHaveBeenCalledWith("Carta", [{ a1: "E3", value: 1 }]);
    client.writeCells.mockClear();
    expect(await menuWriter.updateRows("dish", [{ id: "goulash-de-cordero", cells: { nombre_he: "גולאש" } }])).toEqual({ ok: false, error: "sheet_missing" });
    expect(client.writeCells).not.toHaveBeenCalled();
  });

  it("sections go to Secciones", async () => {
    await readUnderLock();
    client.rereadCells.mockResolvedValue(["montana"]);
    await menuWriter.updateRows("section", [{ id: "montana", cells: { nombre_en: "Mountain" } }]);
    expect(client.writeCells).toHaveBeenCalledWith("Secciones", [{ a1: "D3", value: "Mountain" }]);
  });
});
