// `npm run sheet-template -- --migrate`: generates migrate-spreadsheet.gs with the current tabs and keys, and migrateSpreadsheet
// runs on a fake spreadsheet: adds what's missing, doesn't touch rows, reports old keys and is idempotent.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SHEETS } from "@/adapters/sheets/parsers";
import { CONFIG_KEYS } from "@/features/config/types";

const dir = path.resolve(import.meta.dirname);
execFileSync(process.execPath, [path.join(dir, "generate.mjs"), "--migrate"], { stdio: "ignore" });
const code = fs.readFileSync(path.join(dir, "output", "migrate-spreadsheet.gs"), "utf8");

type Cell = string | number | boolean;

function fakeSpreadsheet(sheetData: Record<string, { values: Cell[][]; maxRows?: number }>) {
  const chainable = (): unknown => new Proxy(() => {}, { get: (_, k) => (k === "build" ? () => ({}) : () => chainable()) });
  const create = (values: Cell[][], maxRows: number) => {
    const cells = values.map((f) => [...f]);
    let max = maxRows;
    let maxCols = Math.max(1, ...cells.map((f) => f.length));
    const lastColumn = () => Math.max(0, ...cells.map((f) => f.reduce<number>((u, v, i) => (v !== "" && v !== undefined ? i + 1 : u), 0)));
    const sh = {
      cells,
      getMaxRows: () => max,
      getMaxColumns: () => maxCols,
      insertRowsAfter: (_: number, n: number) => void (max += n),
      insertColumnsAfter: (_: number, n: number) => void (maxCols += n),
      setFrozenRows: () => {},
      getLastColumn: lastColumn,
      getLastRow: () => cells.reduce<number>((u, f, i) => (f.some((v) => v !== "" && v !== undefined) ? i + 1 : u), 0),
      getProtections: () => [],
      protect: () => chainable(),
      autoResizeColumns: () => {},
      getRange(r: number, c: number, nr = 1, nc = 1) {
        if (nr < 1 || nc < 1) throw new Error(`empty range (${r},${c},${nr},${nc})`);
        if (r + nr - 1 > max) throw new Error("range outside the sheet");
        const range = {
          getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => cells[r - 1 + i]?.[c - 1 + j] ?? "")),
          setValues: (v: Cell[][]) => {
            v.forEach((f, i) => f.forEach((x, j) => ((cells[r - 1 + i] ??= [])[c - 1 + j] = x)));
            return range;
          },
          setValue: (x: Cell) => range.setValues([[x]]),
          setFontWeight: () => range,
          setBackground: () => range,
          setNumberFormat: () => range,
          setDataValidation: () => range,
          insertCheckboxes: () => range,
        };
        return range;
      },
    };
    return sh;
  };
  const sheets = Object.fromEntries(Object.entries(sheetData).map(([n, h]) => [n, create(h.values, h.maxRows ?? 1000)]));
  const ss = {
    getSheetByName: (n: string) => sheets[n] ?? null,
    insertSheet: (n: string) => (sheets[n] = create([], 1)),
    getRange: () => chainable(),
  };
  const logs: string[] = [];
  const run = () =>
    new Function("SpreadsheetApp", "Logger", `${code}\nreturn migrateSpreadsheet();`)(
      { getActiveSpreadsheet: () => ss, newDataValidation: () => chainable(), ProtectionType: { SHEET: "SHEET" } },
      { log: (s: string) => logs.push(s) },
    );
  return { sheets, logs, run };
}

describe("migrate-spreadsheet.gs", () => {
  it("defines migrateSpreadsheet and carries the current tabs and keys", () => {
    expect(code).toContain("function migrateSpreadsheet()");
    expect(code).toContain(`const SHEETS = ${JSON.stringify(SHEETS)};`);
    expect(code).toContain(`const CONFIG_KEYS = ${JSON.stringify(CONFIG_KEYS)};`);
  });

  it("Carta.foto accepts values outside the list (uploaded photos), also when migrating; Mesas.foto doesn't", () => {
    expect(code).toContain('if (name === "Carta" && c === "foto") setDishPhotoValidation(r);');
    expect(code).toMatch(/function setDishPhotoValidation\(r\) \{\n\s+r\.setDataValidation\(SpreadsheetApp\.newDataValidation\(\)\.requireValueInList\(PHOTOS, true\)\.setAllowInvalid\(true\)/);
    expect(code).toMatch(/if \(name === "Carta"\) \{\n\s+const photoCol = header\.indexOf\("foto"\) \+ 1;/);
    expect(code).toContain('if (name === "Mesas" && c === "foto") r.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(PHOTOS, true).setAllowInvalid(false)');
    expect(code).toContain('"carta_emails"');
  });

  it("carries the Textos tab (every column as text) for new spreadsheets and the migration", () => {
    const columns = ["clave", ...["es", "en", "fr", "de", "pt", "zh", "ru", "he"].map((l) => `texto_${l}`)];
    expect(SHEETS.Textos).toEqual(columns);
    expect(code).toContain(`"Textos":${JSON.stringify(columns.map(() => "text"))}`);
    const create = fs.readFileSync(path.join(dir, "output", "create-spreadsheet.gs"), "utf8");
    expect(create).toContain(`"Textos":${JSON.stringify(columns)}`);
    expect(fs.readFileSync(path.join(dir, "output", "Textos.csv"), "utf8")).toBe(`${columns.join()}\n`);
  });

  it("migrates an old spreadsheet without touching rows, reports old keys and changes nothing the second time", () => {
    const oldBookings = SHEETS.Reservas.filter((c) => !["mesa_id", "compartida", "forzada", "llego_en", "liberada_en"].includes(c));
    const row = oldBookings.map((c) => (c === "id" ? "R1" : c === "estado" ? "confirmada" : "x"));
    const p = fakeSpreadsheet({
      Secciones: { values: [[...SHEETS.Secciones]] },
      Carta: { values: [[...SHEETS.Carta]] },
      Horarios: { values: [[...SHEETS.Horarios]] },
      // Header only (getMaxRows() = 1) and missing one column.
      Bloqueos: { values: [SHEETS.Bloqueos.slice(0, -1)], maxRows: 1 },
      Reservas: { values: [oldBookings, row] },
      Config: { values: [["clave", "valor"], ["capacidad_salon", ""], ["duracion_mesa_min", 105], ["max_personas_reserva", 8]] },
    });
    p.run();
    const res = p.sheets.Reservas.cells;
    expect(res[0].slice(oldBookings.length)).toEqual(["mesa_id", "compartida", "forzada", "llego_en", "liberada_en"]);
    expect(res[1].slice(0, row.length)).toEqual(row);
    expect(res[1].length).toBe(row.length);
    expect(p.sheets.Mesas.cells[0]).toEqual([...SHEETS.Mesas]);
    expect(p.sheets.Bloqueos.cells[0]).toEqual([...SHEETS.Bloqueos]);
    // The site texts tab (AD-21, part 2): created with its header only (empty = the code texts).
    expect(p.sheets.Textos.cells).toEqual([[...SHEETS.Textos]]);
    expect(p.logs.at(-1)).toContain("hoja Textos");
    const keys = p.sheets.Config.cells.slice(1).map((f) => f[0]);
    expect(keys.slice(0, 3)).toEqual(["capacidad_salon", "duracion_mesa_min", "max_personas_reserva"]);
    expect(keys).toEqual(expect.arrayContaining([...CONFIG_KEYS]));
    expect(p.sheets.Config.cells[3][1]).toBe(8);
    expect(p.logs).toContain("Config: borrar a mano: capacidad_salon, duracion_mesa_min");

    const before = JSON.stringify(Object.fromEntries(Object.entries(p.sheets).map(([n, s]) => [n, s.cells])));
    p.run();
    expect(JSON.stringify(Object.fromEntries(Object.entries(p.sheets).map(([n, s]) => [n, s.cells])))).toBe(before);
    expect(p.logs.at(-1)).toBe("La planilla ya estaba al día.");
  });

  it("the five newer locales (AD-9): their columns appended to an es/en/fr spreadsheet, rows untouched, and the idiomas key", () => {
    const added = ["de", "pt", "zh", "ru", "he"];
    const old = (cols: readonly string[]) => cols.filter((c) => !added.some((l) => c.endsWith(`_${l}`)));
    const dish = old(SHEETS.Carta).map((c) => (c === "id" ? "locro" : c === "nombre_es" ? "Locro" : c === "precio" ? 40000 : ""));
    const p = fakeSpreadsheet({
      Secciones: { values: [old(SHEETS.Secciones), ["s", 1, "Platos", "", "", true]] },
      Carta: { values: [old(SHEETS.Carta), dish] },
      Textos: { values: [old(SHEETS.Textos), ["h.lede", "Nueva", "", ""]] },
      Config: { values: [["clave", "valor"], ["horario_atencion_es", "Todos los días"]] },
    });
    p.run();
    expect(p.sheets.Carta.cells[0].slice(old(SHEETS.Carta).length)).toEqual(added.flatMap((l) => [`nombre_${l}`]).concat(added.map((l) => `descripcion_${l}`)));
    expect(p.sheets.Carta.cells[1].slice(0, dish.length)).toEqual(dish);
    expect(p.sheets.Secciones.cells[0].slice(-5)).toEqual(added.map((l) => `nombre_${l}`));
    expect(p.sheets.Textos.cells[0].slice(-5)).toEqual(added.map((l) => `texto_${l}`));
    expect(p.sheets.Textos.cells[1]).toEqual(["h.lede", "Nueva", "", ""]);
    const keys = p.sheets.Config.cells.slice(1).map((f) => f[0]);
    expect(keys).toEqual(expect.arrayContaining(["idiomas", ...added.map((l) => `horario_atencion_${l}`)]));
    expect(p.logs.at(-1)).toContain("Carta.nombre_de");
  });
});
