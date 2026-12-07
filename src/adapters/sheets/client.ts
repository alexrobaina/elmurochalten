// Cliente de la service account. Único lugar que importa googleapis (AD-1).
// Lee con UNFORMATTED_VALUE y escribe con RAW (AD-13). Las escrituras las llama solo el servicio de reservas,
// bajo el candado (AD-3).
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

/** Una sola llamada para varias hojas, con valores sin formato (AD-13). */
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
 * Timeout de cada escritura: más corto que el de lectura, para que lectura + escritura terminen dentro del
 * candado de 10 s (el servicio no empieza a escribir si no queda este tiempo, ver WRITE_MS).
 */
const WRITE = { timeout: 4000, retry: false } as const;

/** Varios rangos A1 en una llamada, sin caché. */
export async function readRanges(ranges: string[]): Promise<SheetValues[]> {
  const r = await sheets().spreadsheets.values.batchGet({
    spreadsheetId: env().GOOGLE_SHEET_ID,
    ranges: ranges,
    valueRenderOption: "UNFORMATTED_VALUE",
    dateTimeRenderOption: "FORMATTED_STRING",
    majorDimension: "ROWS",
  });
  return ranges.map((_, i) => (r.data.valueRanges?.[i]?.values ?? []) as SheetValues);
}

/** Agrega una fila al final de la hoja, tal cual (RAW: nada se interpreta como fórmula ni fecha). */
export async function addRow(sheet: SheetName, row: (string | number | boolean)[]): Promise<void> {
  await sheets().spreadsheets.values.append({
    spreadsheetId: env().GOOGLE_SHEET_ID,
    range: `'${sheet}'!A1`,
    valueInputOption: "RAW",
    insertDataOption: "INSERT_ROWS",
    requestBody: { values: [row] },
  }, WRITE);
}

/** Escribe solo esas celdas, en una llamada (RAW). */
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
 * Relectura de la celda `id` justo antes de escribir (AD-14): corta y sin reintentos, porque cuenta dentro del
 * presupuesto del candado (REREAD_MS del servicio).
 */
const REREAD = { timeout: 1500, retry: false } as const;

/** Lee esas celdas sueltas (A1) en una llamada, sin caché. Devuelve el valor de cada una como texto. */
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

/** sheetId numérico de cada hoja (no cambia nunca): lo pide `spreadsheets.batchUpdate`. Se guarda por proceso. */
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

const cellValue = (v: string | number | boolean): sheets_v4.Schema$CellData => ({
  userEnteredValue: typeof v === "number" ? { numberValue: v } : typeof v === "boolean" ? { boolValue: v } : { stringValue: v },
});

/**
 * Agrega filas al final y cambia celdas sueltas de una hoja en un único `spreadsheets.batchUpdate`, que Sheets
 * aplica entero o nada. `stringValue` se guarda como texto: nunca se interpreta como fórmula ni fecha (AD-13).
 * `celdas` usa índices desde 0 (fila 0 = encabezado).
 */
export async function addAndChange(
  sheet: SheetName,
  rows: (string | number | boolean)[][],
  cells: { row: number; column: number; value: string | number | boolean }[],
): Promise<void> {
  const sheetId = (await sheetIds())[sheet];
  if (sheetId === undefined) throw new Error(`no existe la hoja ${sheet}`);
  const requests: sheets_v4.Schema$Request[] = [
    ...cells.map((c) => ({
      updateCells: { start: { sheetId, rowIndex: c.row, columnIndex: c.column }, rows: [{ values: [cellValue(c.value)] }], fields: "userEnteredValue" },
    })),
    ...(rows.length ? [{ appendCells: { sheetId, rows: rows.map((f) => ({ values: f.map(cellValue) })), fields: "userEnteredValue" } }] : []),
  ];
  if (!requests.length) return;
  await sheets().spreadsheets.batchUpdate({ spreadsheetId: env().GOOGLE_SHEET_ID, requestBody: { requests } }, WRITE);
}

/** Letra de columna (1 → A, 27 → AA). */
export function letter(n: number): string {
  let s = "";
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
