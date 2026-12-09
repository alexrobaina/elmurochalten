// Horarios, Mesas and Config in Sheets (AD-21, part 3b) with the mocked client: Horarios rows by day + time, Mesas by
// `id`, Config upserted by `clave`; identity cells re-read first, columns by header, only the given cells, RAW + safeCell
// (AD-13, AD-14).
import { beforeEach, describe, expect, it, vi } from "vitest";

const client = vi.hoisted(() => ({
  batchGet: vi.fn(),
  addRow: vi.fn(),
  writeCells: vi.fn(),
  rereadCells: vi.fn(),
  readRanges: vi.fn(),
  deleteRow: vi.fn(),
  deleteRows: vi.fn(),
  addAndChange: vi.fn(),
  sheetIds: vi.fn(),
}));
vi.mock("./client", async (original) => ({ ...(await original<typeof import("./client")>()), ...client }));
vi.mock("./cached-reads", () => ({ readPublicSheets: async () => null, readBookingSheets: async () => null, readTextSheet: async () => null, WRITE_SHEETS: [] }));

const { settingsWriter } = await import("./index");

// Another column order: Saturday 20:00 on row 4, typed as a time-formatted cell (a fraction).
const horarios = [["hora", "activo", "dia_semana"], ["18:00", true, 6], ["19:00", true, "6"], [20 / 24, true, 6], ["", false, ""]];
const mesas = [
  ["id", "nombre", "orden", "min_personas", "max_personas", "compartida", "web", "activo", "foto"],
  [1, "Mesa 1", 1, 2, 2, false, true, true, ""],
  ["7", "Ventana", 7, 2, 2, false, true, true, ""],
  ["", "", "", "", "", false, true, true, ""],
];
const config = [["valor", "clave"], [4, "max_personas_reserva"], [15, "tolerancia_min"], ["", "whatsapp"]];

async function readUnderLock(tabs: { Horarios?: unknown[][]; Mesas?: unknown[][] } = {}) {
  client.batchGet.mockResolvedValue({ Horarios: tabs.Horarios ?? horarios, Mesas: tabs.Mesas ?? mesas, Config: config });
  client.sheetIds.mockResolvedValue({ Horarios: 1, Mesas: 2, Config: 3 });
  const r = await settingsWriter.readForWrite();
  expect(r.ok).toBe(true);
  client.batchGet.mockClear();
  return r;
}

beforeEach(() => {
  for (const f of Object.values(client)) f.mockReset();
});

describe("settings writer (Sheets) · read", () => {
  it("reads the three tabs uncached in one call, with every Mesas id", async () => {
    const r = await readUnderLock();
    expect(r.ok && r.data.schedules.map((s) => `${s.weekday} ${s.time}`)).toEqual(["6 18:00", "6 19:00", "6 20:00"]);
    expect(r.ok && r.data.tableIds).toEqual(["1", "7"]);
    expect(r.ok && r.data.config).toEqual([
      { clave: "max_personas_reserva", valor: "4" },
      { clave: "tolerancia_min", valor: "15" },
      { clave: "whatsapp", valor: "" },
    ]);
  });

  it("Sheets down: service_unavailable", async () => {
    client.batchGet.mockRejectedValue(new Error("503"));
    expect(await settingsWriter.readForWrite()).toEqual({ ok: false, error: "service_unavailable" });
  });
});

describe("settings writer (Sheets) · Horarios by day + time", () => {
  it("re-reads the day and time cells (the fraction comes back as text) and writes only activo", async () => {
    await readUnderLock();
    client.rereadCells.mockResolvedValue(["6", "0.8333333333333334"]);
    expect(await settingsWriter.updateSchedules([{ key: { weekday: 6, time: "20:00" }, cells: { activo: false } }])).toEqual({ ok: true, data: null });
    expect(client.rereadCells).toHaveBeenCalledWith("Horarios", ["C4", "A4"]);
    expect(client.writeCells).toHaveBeenCalledWith("Horarios", [{ a1: "B4", value: false }]);
  });

  it("row moved meanwhile: located again by reading both identity columns", async () => {
    await readUnderLock();
    client.rereadCells.mockResolvedValue(["6", "19:00"]);
    client.readRanges.mockResolvedValue([
      [["dia_semana"], [1], [6], [6], [6]],
      [["hora"], ["18:00"], ["18:00"], ["19:00"], ["20:00"]],
    ]);
    await settingsWriter.updateSchedules([{ key: { weekday: 6, time: "20:00" }, cells: { activo: false } }]);
    expect(client.readRanges).toHaveBeenCalledWith(["'Horarios'!C:C", "'Horarios'!A:A"], true);
    expect(client.writeCells).toHaveBeenCalledWith("Horarios", [{ a1: "B5", value: false }]);
  });

  it("a time no longer in the sheet: not_found, nothing written", async () => {
    await readUnderLock();
    expect(await settingsWriter.updateSchedules([{ key: { weekday: 1, time: "20:00" }, cells: { activo: false } }])).toEqual({ ok: false, error: "not_found" });
    expect(client.writeCells).not.toHaveBeenCalled();
  });

  it("addSchedule: fills the empty template row after checking its day is empty", async () => {
    await readUnderLock();
    client.rereadCells.mockResolvedValue([""]);
    await settingsWriter.addSchedule({ dia_semana: 2, hora: "21:00", activo: true });
    expect(client.rereadCells).toHaveBeenCalledWith("Horarios", ["C5"]);
    expect(client.writeCells).toHaveBeenCalledWith("Horarios", [
      { a1: "C5", value: 2 },
      { a1: "A5", value: "21:00" },
      { a1: "B5", value: true },
    ]);
  });

  it("a time typed twice: re-reads both rows, writes activo on both and deletes both in one call", async () => {
    await readUnderLock({ Horarios: [...horarios.slice(0, 4), ["20:00:00", false, "6"]] });
    client.rereadCells.mockResolvedValue(["6", "0.8333333333333334", "6", "20:00:00"]);
    await settingsWriter.updateSchedules([{ key: { weekday: 6, time: "20:00" }, cells: { activo: false } }]);
    expect(client.rereadCells).toHaveBeenCalledWith("Horarios", ["C4", "A4", "C5", "A5"]);
    expect(client.writeCells).toHaveBeenCalledWith("Horarios", [
      { a1: "B4", value: false },
      { a1: "B5", value: false },
    ]);
    await settingsWriter.deleteSchedule({ weekday: 6, time: "20:00" });
    expect(client.deleteRows).toHaveBeenCalledWith("Horarios", [4, 5]);
  });

  it("rows moved and no time left in the lock's budget after locating them: service_unavailable, nothing written", async () => {
    await readUnderLock();
    client.rereadCells.mockResolvedValue(["6", "19:00"]);
    client.readRanges.mockResolvedValue([
      [["dia_semana"], [6]],
      [["hora"], [20 / 24]],
    ]);
    expect(await settingsWriter.updateSchedules([{ key: { weekday: 6, time: "20:00" }, cells: { activo: false } }], () => false)).toEqual({ ok: false, error: "service_unavailable" });
    expect(await settingsWriter.deleteSchedule({ weekday: 6, time: "20:00" }, () => false)).toEqual({ ok: false, error: "service_unavailable" });
    expect(client.writeCells).not.toHaveBeenCalled();
    expect(client.deleteRows).not.toHaveBeenCalled();
  });

  it("addSchedule with no template row left: appended in the real header order", async () => {
    await readUnderLock({ Horarios: horarios.slice(0, 4) });
    await settingsWriter.addSchedule({ dia_semana: 2, hora: "21:00", activo: true });
    expect(client.addRow).toHaveBeenCalledWith("Horarios", ["21:00", true, 2]);
    expect(client.rereadCells).not.toHaveBeenCalled();
  });

  it("addSchedule when someone typed in the template row meanwhile: service_unavailable, nothing written", async () => {
    await readUnderLock();
    client.rereadCells.mockResolvedValue(["3"]);
    expect(await settingsWriter.addSchedule({ dia_semana: 2, hora: "21:00", activo: true })).toEqual({ ok: false, error: "service_unavailable" });
    expect(client.writeCells).not.toHaveBeenCalled();
    expect(client.addRow).not.toHaveBeenCalled();
  });

  it("deleteSchedule: re-reads its identity and deletes that row", async () => {
    await readUnderLock();
    client.rereadCells.mockResolvedValue(["6", "19:00"]);
    expect(await settingsWriter.deleteSchedule({ weekday: 6, time: "19:00" })).toEqual({ ok: true, data: null });
    expect(client.deleteRows).toHaveBeenCalledWith("Horarios", [3]);
  });
});

describe("settings writer (Sheets) · Mesas by id", () => {
  it("an id typed as a number: re-read and written by header, the name through safeCell", async () => {
    await readUnderLock();
    client.rereadCells.mockResolvedValue(["1"]);
    await settingsWriter.updateTables([{ id: "1", cells: { nombre: "+Barra", max_personas: 3 } }]);
    expect(client.rereadCells).toHaveBeenCalledWith("Mesas", ["A2"]);
    expect(client.writeCells).toHaveBeenCalledWith("Mesas", [
      { a1: "B2", value: "'+Barra" },
      { a1: "E2", value: 3 },
    ]);
  });

  it("moving swaps orden of two rows in one write", async () => {
    await readUnderLock();
    client.rereadCells.mockResolvedValue(["1", "7"]);
    await settingsWriter.updateTables([
      { id: "1", cells: { orden: 7 } },
      { id: "7", cells: { orden: 1 } },
    ]);
    expect(client.writeCells).toHaveBeenCalledWith("Mesas", [
      { a1: "C2", value: 7 },
      { a1: "C3", value: 1 },
    ]);
  });

  it("addTable: the empty template row (only checkboxes)", async () => {
    await readUnderLock();
    client.rereadCells.mockResolvedValue([""]);
    await settingsWriter.addTable({ id: "9", orden: 8, nombre: "", min_personas: 2, max_personas: 4, compartida: false, web: true, activo: true, foto: "" });
    expect(client.rereadCells).toHaveBeenCalledWith("Mesas", ["A4"]);
    expect(client.writeCells.mock.calls[0][1]).toContainEqual({ a1: "A4", value: "9" });
  });
});

describe("settings writer (Sheets) · Mesas new rows", () => {
  const cells = { id: "9", orden: 8, nombre: "", min_personas: 2, max_personas: 4, compartida: false, web: true, activo: true, foto: "" };

  it("addTable with no template row left: appended in the real header order", async () => {
    await readUnderLock({ Mesas: mesas.slice(0, 3) });
    await settingsWriter.addTable(cells);
    expect(client.addRow).toHaveBeenCalledWith("Mesas", ["9", "", 8, 2, 4, false, true, true, ""]);
  });

  it("addTable when the template row is taken on re-read: service_unavailable, nothing written", async () => {
    await readUnderLock();
    client.rereadCells.mockResolvedValue(["12"]);
    expect(await settingsWriter.addTable(cells)).toEqual({ ok: false, error: "service_unavailable" });
    expect(client.writeCells).not.toHaveBeenCalled();
    expect(client.addRow).not.toHaveBeenCalled();
  });
});

describe("settings writer (Sheets) · Config upsert by clave", () => {
  it("an existing key: re-reads its clave and writes only valor; WhatsApp's + without a quote", async () => {
    await readUnderLock();
    client.rereadCells.mockResolvedValue(["tolerancia_min", "whatsapp"]);
    await settingsWriter.upsertConfig([
      { key: "tolerancia_min", value: 20 },
      { key: "whatsapp", value: "+5492962123456" },
    ]);
    expect(client.rereadCells).toHaveBeenCalledWith("Config", ["B3", "B4"]);
    expect(client.writeCells).toHaveBeenCalledWith("Config", [
      { a1: "A3", value: 20 },
      { a1: "A4", value: "+5492962123456" },
    ]);
    expect(client.addAndChange).not.toHaveBeenCalled();
  });

  it("a key with no row: appended with its changed cells in one call, free text through safeCell", async () => {
    await readUnderLock();
    client.rereadCells.mockResolvedValue(["tolerancia_min"]);
    await settingsWriter.upsertConfig([
      { key: "tolerancia_min", value: 20 },
      { key: "horario_atencion_es", value: "-Todos los días" },
    ]);
    expect(client.addAndChange).toHaveBeenCalledWith("Config", [["'-Todos los días", "horario_atencion_es"]], [{ row: 2, column: 0, value: 20 }]);
    expect(client.writeCells).not.toHaveBeenCalled();
  });

  it("write fails: service_unavailable", async () => {
    await readUnderLock();
    client.rereadCells.mockResolvedValue(["tolerancia_min"]);
    client.writeCells.mockRejectedValue(new Error("timeout"));
    expect(await settingsWriter.upsertConfig([{ key: "tolerancia_min", value: 20 }])).toEqual({ ok: false, error: "service_unavailable" });
  });
});
