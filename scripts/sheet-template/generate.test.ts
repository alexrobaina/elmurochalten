// `npm run planilla -- --migrar`: genera migrate-spreadsheet.gs con las hojas y claves actuales, y migrarPlanilla
// corre sobre una planilla falsa: suma lo que falta, no toca filas, avisa las claves viejas y es idempotente.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { HOJAS } from "@/adapters/sheets/parsers";
import { CLAVES_CONFIG } from "@/features/config/types";

const dir = path.resolve(import.meta.dirname);
execFileSync(process.execPath, [path.join(dir, "generate.mjs"), "--migrar"], { stdio: "ignore" });
const codigo = fs.readFileSync(path.join(dir, "output", "migrate-spreadsheet.gs"), "utf8");

type Celda = string | number | boolean;

function planillaFalsa(hojas: Record<string, { valores: Celda[][]; maxRows?: number }>) {
  const encadenable = (): unknown => new Proxy(() => {}, { get: (_, k) => (k === "build" ? () => ({}) : () => encadenable()) });
  const crear = (valores: Celda[][], maxRows: number) => {
    const celdas = valores.map((f) => [...f]);
    let max = maxRows;
    let maxCols = Math.max(1, ...celdas.map((f) => f.length));
    const ultimaColumna = () => Math.max(0, ...celdas.map((f) => f.reduce<number>((u, v, i) => (v !== "" && v !== undefined ? i + 1 : u), 0)));
    const sh = {
      celdas,
      getMaxRows: () => max,
      getMaxColumns: () => maxCols,
      insertRowsAfter: (_: number, n: number) => void (max += n),
      insertColumnsAfter: (_: number, n: number) => void (maxCols += n),
      setFrozenRows: () => {},
      getLastColumn: ultimaColumna,
      getLastRow: () => celdas.reduce<number>((u, f, i) => (f.some((v) => v !== "" && v !== undefined) ? i + 1 : u), 0),
      getProtections: () => [],
      protect: () => encadenable(),
      autoResizeColumns: () => {},
      getRange(r: number, c: number, nr = 1, nc = 1) {
        if (nr < 1 || nc < 1) throw new Error(`rango vacío (${r},${c},${nr},${nc})`);
        if (r + nr - 1 > max) throw new Error("rango fuera de la hoja");
        const rango = {
          getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => celdas[r - 1 + i]?.[c - 1 + j] ?? "")),
          setValues: (v: Celda[][]) => {
            v.forEach((f, i) => f.forEach((x, j) => ((celdas[r - 1 + i] ??= [])[c - 1 + j] = x)));
            return rango;
          },
          setValue: (x: Celda) => rango.setValues([[x]]),
          setFontWeight: () => rango,
          setBackground: () => rango,
          setNumberFormat: () => rango,
          setDataValidation: () => rango,
          insertCheckboxes: () => rango,
        };
        return rango;
      },
    };
    return sh;
  };
  const sheets = Object.fromEntries(Object.entries(hojas).map(([n, h]) => [n, crear(h.valores, h.maxRows ?? 1000)]));
  const ss = {
    getSheetByName: (n: string) => sheets[n] ?? null,
    insertSheet: (n: string) => (sheets[n] = crear([], 1)),
    getRange: () => encadenable(),
  };
  const logs: string[] = [];
  const correr = () =>
    new Function("SpreadsheetApp", "Logger", `${codigo}\nreturn migrarPlanilla();`)(
      { getActiveSpreadsheet: () => ss, newDataValidation: () => encadenable(), ProtectionType: { SHEET: "SHEET" } },
      { log: (s: string) => logs.push(s) },
    );
  return { sheets, logs, correr };
}

describe("migrate-spreadsheet.gs", () => {
  it("existe migrarPlanilla y lleva las hojas y claves actuales", () => {
    expect(codigo).toContain("function migrarPlanilla()");
    expect(codigo).toContain(`const HOJAS = ${JSON.stringify(HOJAS)};`);
    expect(codigo).toContain(`const CLAVES_CONFIG = ${JSON.stringify(CLAVES_CONFIG)};`);
  });

  it("migra una planilla vieja sin tocar filas, avisa las claves viejas y la segunda vez no cambia nada", () => {
    const viejaReservas = HOJAS.Reservas.filter((c) => !["mesa_id", "compartida", "forzada", "llego_en", "liberada_en"].includes(c));
    const fila = viejaReservas.map((c) => (c === "id" ? "R1" : c === "estado" ? "confirmada" : "x"));
    const p = planillaFalsa({
      Secciones: { valores: [[...HOJAS.Secciones]] },
      Carta: { valores: [[...HOJAS.Carta]] },
      Horarios: { valores: [[...HOJAS.Horarios]] },
      // Solo el encabezado (getMaxRows() = 1) y le falta una columna.
      Bloqueos: { valores: [HOJAS.Bloqueos.slice(0, -1)], maxRows: 1 },
      Reservas: { valores: [viejaReservas, fila] },
      Config: { valores: [["clave", "valor"], ["capacidad_salon", ""], ["duracion_mesa_min", 105], ["max_personas_reserva", 8]] },
    });
    p.correr();
    const res = p.sheets.Reservas.celdas;
    expect(res[0].slice(viejaReservas.length)).toEqual(["mesa_id", "compartida", "forzada", "llego_en", "liberada_en"]);
    expect(res[1].slice(0, fila.length)).toEqual(fila);
    expect(res[1].length).toBe(fila.length);
    expect(p.sheets.Mesas.celdas[0]).toEqual([...HOJAS.Mesas]);
    expect(p.sheets.Bloqueos.celdas[0]).toEqual([...HOJAS.Bloqueos]);
    const claves = p.sheets.Config.celdas.slice(1).map((f) => f[0]);
    expect(claves.slice(0, 3)).toEqual(["capacidad_salon", "duracion_mesa_min", "max_personas_reserva"]);
    expect(claves).toEqual(expect.arrayContaining([...CLAVES_CONFIG]));
    expect(p.sheets.Config.celdas[3][1]).toBe(8);
    expect(p.logs).toContain("Config: borrar a mano: capacidad_salon, duracion_mesa_min");

    const antes = JSON.stringify(Object.fromEntries(Object.entries(p.sheets).map(([n, s]) => [n, s.celdas])));
    p.correr();
    expect(JSON.stringify(Object.fromEntries(Object.entries(p.sheets).map(([n, s]) => [n, s.celdas])))).toBe(antes);
    expect(p.logs.at(-1)).toBe("La planilla ya estaba al día.");
  });
});
