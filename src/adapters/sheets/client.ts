// Service account client. The only place that imports googleapis (AD-1).
// Reads with UNFORMATTED_VALUE and writes with RAW (AD-13). Writes are called only by the booking service (under the
// `reservas` lock, AD-3), the menu editor (under the `carta` lock, AD-21), the texts editor (under the `textos`
// lock, AD-21) and the settings editor (Horarios, Mesas and Config, under the `reservas` lock, AD-21).
import { google, type sheets_v4 } from "googleapis";
import { env } from "@/lib/env";
import type { SheetName, SheetValues } from "./parsers";

let client: sheets_v4.Sheets | undefined;

function sheets(): sheets_v4.Sheets {
  if (client) return client;
  const e = env();
  const auth = new google.auth.JWT({
    email: e.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    key: e.GOOGLE_PRIVATE_KEY,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
  client = google.sheets({ version: "v4", auth, timeout: 8000, retry: true });
  return client;
}

/** A single call for several tabs, with unformatted values (AD-13). */
export async function batchGet<H extends SheetName>(tabs: readonly H[]): Promise<Record<H, SheetValues>> {
  const r = await sheets().spreadsheets.values.batchGet({
    spreadsheetId: env().GOOGLE_SHEET_ID,
    ranges: tabs.map((h) => `'${h}'`),
    valueRenderOption: "UNFORMATTED_VALUE",
    dateTimeRenderOption: "FORMATTED_STRING",
    majorDimension: "ROWS",
  });
  const ranges = r.data.valueRanges ?? [];
  return Object.fromEntries(tabs.map((h, i) => [h, (ranges[i]?.values ?? []) as SheetValues])) as Record<H, SheetValues>;
}

/**
 * Did Sheets reject the read because the tab doesn't exist? (400 "Unable to parse range: 'Textos'".) A tab added after
 * launch (Textos) is read on its own and treated as "not migrated yet", never as Sheets being down.
 */
export function isMissingSheet(error: unknown): boolean {
  const e = error as { code?: unknown; status?: unknown; message?: unknown } | null;
  const status = Number(e?.status ?? e?.code);
  return status === 400 && /unable to parse range/i.test(String(e?.message ?? ""));
}

/**
 * Timeout of each write: shorter than the read one, so read + write finish within the
 * 10 s lock (the service doesn't start writing if this much time isn't left, see WRITE_MS).
 */
const WRITE = { timeout: 4000, retry: false } as const;

/**
 * Several A1 ranges in one call, uncached. `quick`: with the re-read's short timeout and no retries (a read inside a
 * lock's budget, like locating rows someone moved).
 */
export async function readRanges(ranges: string[], quick = false): Promise<SheetValues[]> {
  const r = await sheets().spreadsheets.values.batchGet(
    {
      spreadsheetId: env().GOOGLE_SHEET_ID,
      ranges: ranges,
      valueRenderOption: "UNFORMATTED_VALUE",
      dateTimeRenderOption: "FORMATTED_STRING",
      majorDimension: "ROWS",
    },
    quick ? REREAD : undefined,
  );
  return ranges.map((_, i) => (r.data.valueRanges?.[i]?.values ?? []) as SheetValues);
}

/** Appends a row at the end of the sheet, as is (RAW: nothing is interpreted as a formula or date). */
export async function addRow(sheet: SheetName, row: (string | number | boolean)[]): Promise<void> {
  await sheets().spreadsheets.values.append({
    spreadsheetId: env().GOOGLE_SHEET_ID,
    range: `'${sheet}'!A1`,
    valueInputOption: "RAW",
    insertDataOption: "INSERT_ROWS",
    requestBody: { values: [row] },
  }, WRITE);
}

/** Writes only those cells, in one call (RAW). */
export async function writeCells(sheet: SheetName, cells: { a1: string; value: string | number | boolean }[]): Promise<void> {
  await sheets().spreadsheets.values.batchUpdate({
    spreadsheetId: env().GOOGLE_SHEET_ID,
    requestBody: {
      valueInputOption: "RAW",
      data: cells.map((c) => ({ range: `'${sheet}'!${c.a1}`, values: [[c.value]] })),
    },
  }, WRITE);
}

/**
 * Re-read of the `id` cell right before writing (AD-14): short and without retries, because it counts against the
 * lock budget (the service's REREAD_MS).
 */
const REREAD = { timeout: 1500, retry: false } as const;

/** Reads those individual cells (A1) in one call, uncached. Returns each one's value as text. */
export async function rereadCells(sheet: SheetName, a1: string[]): Promise<string[]> {
  if (!a1.length) return [];
  const r = await sheets().spreadsheets.values.batchGet({
    spreadsheetId: env().GOOGLE_SHEET_ID,
    ranges: a1.map((c) => `'${sheet}'!${c}`),
    valueRenderOption: "UNFORMATTED_VALUE",
    majorDimension: "ROWS",
  }, REREAD);
  return a1.map((_, i) => String(r.data.valueRanges?.[i]?.values?.[0]?.[0] ?? "").trim());
}

/** Numeric sheetId of each tab (never changes): required by `spreadsheets.batchUpdate`. Kept per process. */
let ids: Promise<Record<string, number>> | undefined;
export function sheetIds(): Promise<Record<string, number>> {
  ids ??= sheets()
    .spreadsheets.get({ spreadsheetId: env().GOOGLE_SHEET_ID, fields: "sheets.properties(sheetId,title)" })
    .then((r) => Object.fromEntries((r.data.sheets ?? []).map((h) => [h.properties?.title ?? "", h.properties?.sheetId ?? 0])))
    .catch((error) => {
      ids = undefined;
      throw error;
    });
  return ids;
}

/**
 * The sheetId of one tab. The ids are cached per process: a tab created after that (Textos, by `--migrate`, on a warm
 * instance) isn't in them, so on a miss the cache is dropped and fetched once more before giving up.
 */
async function sheetIdOf(sheet: SheetName): Promise<number> {
  let id = (await sheetIds())[sheet];
  if (id === undefined) {
    ids = undefined;
    id = (await sheetIds())[sheet];
  }
  if (id === undefined) throw new Error(`sheet ${sheet} doesn't exist`);
  return id;
}

const cellValue = (v: string | number | boolean): sheets_v4.Schema$CellData => ({
  userEnteredValue: typeof v === "number" ? { numberValue: v } : typeof v === "boolean" ? { boolValue: v } : { stringValue: v },
});

/**
 * Appends rows and changes individual cells of a sheet in a single `spreadsheets.batchUpdate`, which Sheets
 * applies all or nothing. `stringValue` is stored as text: never interpreted as a formula or date (AD-13).
 * `cells` uses 0-based indices (row 0 = header).
 */
export async function addAndChange(
  sheet: SheetName,
  rows: (string | number | boolean)[][],
  cells: { row: number; column: number; value: string | number | boolean }[],
): Promise<void> {
  const sheetId = await sheetIdOf(sheet);
  const requests: sheets_v4.Schema$Request[] = [
    ...cells.map((c) => ({
      updateCells: { start: { sheetId, rowIndex: c.row, columnIndex: c.column }, rows: [{ values: [cellValue(c.value)] }], fields: "userEnteredValue" },
    })),
    ...(rows.length ? [{ appendCells: { sheetId, rows: rows.map((f) => ({ values: f.map(cellValue) })), fields: "userEnteredValue" } }] : []),
  ];
  if (!requests.length) return;
  await sheets().spreadsheets.batchUpdate({ spreadsheetId: env().GOOGLE_SHEET_ID, requestBody: { requests } }, WRITE);
}

/** Column letter (1 → A, 27 → AA). */
export function letter(n: number): string {
  let s = "";
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** Deletes one row (1 = header, as in the spreadsheet) of a sheet. Only for Secciones and Carta (AD-21). */
export async function deleteRow(sheet: SheetName, row: number): Promise<void> {
  const sheetId = await sheetIdOf(sheet);
  await sheets().spreadsheets.batchUpdate(
    {
      spreadsheetId: env().GOOGLE_SHEET_ID,
      requestBody: { requests: [{ deleteDimension: { range: { sheetId, dimension: "ROWS", startIndex: row - 1, endIndex: row } } }] },
    },
    WRITE,
  );
}

/**
 * Deletes several rows (1 = header) of a sheet in one all-or-nothing call, from the bottom up so each index still points
 * to its row. Only for Horarios (a day + time typed twice, AD-21 part 3b).
 */
export async function deleteRows(sheet: SheetName, rows: number[]): Promise<void> {
  const sheetId = await sheetIdOf(sheet);
  const requests = [...new Set(rows)]
    .sort((a, b) => b - a)
    .map((row) => ({ deleteDimension: { range: { sheetId, dimension: "ROWS" as const, startIndex: row - 1, endIndex: row } } }));
  if (!requests.length) return;
  await sheets().spreadsheets.batchUpdate({ spreadsheetId: env().GOOGLE_SHEET_ID, requestBody: { requests } }, WRITE);
}
