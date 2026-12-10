// Row identity (AD-14): a row is found by `id` and a column by its header, never by position.
// Pure functions shared by the Sheets adapter and the local one (which keeps the tabs in memory with the same shape).
import { ADDED_LOCALE_COLUMNS, SHEETS, TEXTS_REQUIRED_COLUMNS, type SheetName, type SheetValues } from "./parsers";

type Cell = string | number | boolean;

const normal = (c: unknown) => String(c ?? "").trim().toLowerCase();

/** Model columns missing from the real header (without them nothing is written). */
export const missingColumns = (sheet: SheetName, header: unknown[]) =>
  SHEETS[sheet].filter((c) => !header.some((e) => normal(e) === c));

/**
 * Textos columns that keep the tab from being used: `clave` and the first three locales. The columns of the locales added
 * later may be missing (those languages show the code texts until `npm run sheet-template -- --migrate`).
 */
export const missingTextColumns = (header: unknown[]) => TEXTS_REQUIRED_COLUMNS.filter((c) => !header.some((e) => normal(e) === c));

/**
 * Cells to write on a spreadsheet that may not be migrated yet (AD-2, AD-9): an empty cell of a newer locale's column
 * that the sheet doesn't have is left out (there's nothing to write); a text for it can't be stored, so the whole write
 * is `sheet_missing` (the panel: "Falta migrar la planilla para ese idioma"). Other columns are passed on as they are.
 */
export function fitCells<V extends Cell>(header: unknown[], cells: Record<string, V>): { ok: true; cells: Record<string, V> } | { ok: false } {
  const out: Record<string, V> = {};
  for (const [name, value] of Object.entries(cells)) {
    if (ADDED_LOCALE_COLUMNS.has(name) && column(header, name) < 0) {
      if (String(value ?? "").trim() !== "") return { ok: false };
      continue;
    }
    out[name] = value;
  }
  return { ok: true, cells: out };
}

/** The row in the sheet's real column order; columns the app doesn't know stay empty. */
export const orderRow = (header: unknown[], cells: Record<string, Cell>): Cell[] =>
  header.map((e) => cells[normal(e)] ?? "");

/** Row number (1 = header, as in the spreadsheet) of the row with that id (or that value in `idColumn`), or null. */
export function rowOfId(values: SheetValues, id: string, idColumn = "id"): number | null {
  const col = (values[0] ?? []).findIndex((e) => normal(e) === idColumn);
  if (col < 0) return null;
  for (let i = 1; i < values.length; i++) if (String(values[i]?.[col] ?? "").trim() === id) return i + 1;
  return null;
}

/** Index (0 = A) of a column by its header, or -1. */
export const column = (header: unknown[], name: string) => header.findIndex((e) => normal(e) === name);

const hasData = (row: unknown[] | undefined) => (row ?? []).some((c) => typeof c !== "boolean" && String(c ?? "").trim() !== "");

/**
 * Row number (1 = header) where a new row goes: right after the last one with data. Template rows that only carry
 * checkboxes count as empty, so a new dish lands under the others and not at row 1001.
 */
export function nextFreeRow(values: SheetValues): number {
  let last = 1;
  for (let i = 1; i < values.length; i++) if (hasData(values[i])) last = i + 1;
  return last + 1;
}
