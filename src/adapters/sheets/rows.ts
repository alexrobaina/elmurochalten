// Row identity (AD-14): a row is found by `id` and a column by its header, never by position.
// Pure functions shared by the Sheets adapter and the local one (which keeps the tabs in memory with the same shape).
import { SHEETS, type SheetName, type SheetValues } from "./parsers";

type Cell = string | number | boolean;

const normal = (c: unknown) => String(c ?? "").trim().toLowerCase();

/** Model columns missing from the real header (without them nothing is written). */
export const missingColumns = (sheet: SheetName, header: unknown[]) =>
  SHEETS[sheet].filter((c) => !header.some((e) => normal(e) === c));

/** The row in the sheet's real column order; columns the app doesn't know stay empty. */
export const orderRow = (header: unknown[], cells: Record<string, Cell>): Cell[] =>
  header.map((e) => cells[normal(e)] ?? "");

/** Row number (1 = header, as in the spreadsheet) of the row with that id, or null. */
export function rowOfId(values: SheetValues, id: string): number | null {
  const col = (values[0] ?? []).findIndex((e) => normal(e) === "id");
  if (col < 0) return null;
  for (let i = 1; i < values.length; i++) if (String(values[i]?.[col] ?? "").trim() === id) return i + 1;
  return null;
}

/** Index (0 = A) of a column by its header, or -1. */
export const column = (header: unknown[], name: string) => header.findIndex((e) => normal(e) === name);
