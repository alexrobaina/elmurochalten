// Cliente de la service account. Único lugar que importa googleapis (AD-1).
// Lee con UNFORMATTED_VALUE y escribe con RAW (AD-13). Las escrituras las llama solo el servicio de reservas,
// bajo el candado (AD-3).
import { google, type sheets_v4 } from "googleapis";
import { env } from "@/lib/env";
import type { NombreHoja, Valores } from "./parsers";

let cliente: sheets_v4.Sheets | undefined;

function sheets(): sheets_v4.Sheets {
  if (cliente) return cliente;
  const e = env();
  const auth = new google.auth.JWT({
    email: e.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    key: e.GOOGLE_PRIVATE_KEY,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
  cliente = google.sheets({ version: "v4", auth, timeout: 8000, retry: true });
  return cliente;
}

/** Una sola llamada para varias hojas, con valores sin formato (AD-13). */
export async function batchGet<H extends NombreHoja>(hojas: readonly H[]): Promise<Record<H, Valores>> {
  const r = await sheets().spreadsheets.values.batchGet({
    spreadsheetId: env().GOOGLE_SHEET_ID,
    ranges: hojas.map((h) => `'${h}'`),
    valueRenderOption: "UNFORMATTED_VALUE",
    dateTimeRenderOption: "FORMATTED_STRING",
    majorDimension: "ROWS",
  });
  const rangos = r.data.valueRanges ?? [];
  return Object.fromEntries(hojas.map((h, i) => [h, (rangos[i]?.values ?? []) as Valores])) as Record<H, Valores>;
}

/**
 * Timeout de cada escritura: más corto que el de lectura, para que lectura + escritura terminen dentro del
 * candado de 10 s (el servicio no empieza a escribir si no queda este tiempo, ver ESCRITURA_MS).
 */
const ESCRITURA = { timeout: 4000, retry: false } as const;

/** Varios rangos A1 en una llamada, sin caché. */
export async function leerRangos(rangos: string[]): Promise<Valores[]> {
  const r = await sheets().spreadsheets.values.batchGet({
    spreadsheetId: env().GOOGLE_SHEET_ID,
    ranges: rangos,
    valueRenderOption: "UNFORMATTED_VALUE",
    dateTimeRenderOption: "FORMATTED_STRING",
    majorDimension: "ROWS",
  });
  return rangos.map((_, i) => (r.data.valueRanges?.[i]?.values ?? []) as Valores);
}

/** Agrega una fila al final de la hoja, tal cual (RAW: nada se interpreta como fórmula ni fecha). */
export async function agregarFila(hoja: NombreHoja, fila: (string | number | boolean)[]): Promise<void> {
  await sheets().spreadsheets.values.append({
    spreadsheetId: env().GOOGLE_SHEET_ID,
    range: `'${hoja}'!A1`,
    valueInputOption: "RAW",
    insertDataOption: "INSERT_ROWS",
    requestBody: { values: [fila] },
  }, ESCRITURA);
}

/** Escribe solo esas celdas, en una llamada (RAW). */
export async function escribirCeldas(hoja: NombreHoja, celdas: { a1: string; valor: string | number | boolean }[]): Promise<void> {
  await sheets().spreadsheets.values.batchUpdate({
    spreadsheetId: env().GOOGLE_SHEET_ID,
    requestBody: {
      valueInputOption: "RAW",
      data: celdas.map((c) => ({ range: `'${hoja}'!${c.a1}`, values: [[c.valor]] })),
    },
  }, ESCRITURA);
}

/**
 * Relectura de la celda `id` justo antes de escribir (AD-14): corta y sin reintentos, porque cuenta dentro del
 * presupuesto del candado (RELECTURA_MS del servicio).
 */
const RELECTURA = { timeout: 1500, retry: false } as const;

/** Lee esas celdas sueltas (A1) en una llamada, sin caché. Devuelve el valor de cada una como texto. */
export async function releerCeldas(hoja: NombreHoja, a1: string[]): Promise<string[]> {
  if (!a1.length) return [];
  const r = await sheets().spreadsheets.values.batchGet({
    spreadsheetId: env().GOOGLE_SHEET_ID,
    ranges: a1.map((c) => `'${hoja}'!${c}`),
    valueRenderOption: "UNFORMATTED_VALUE",
    majorDimension: "ROWS",
  }, RELECTURA);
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

const valorCelda = (v: string | number | boolean): sheets_v4.Schema$CellData => ({
  userEnteredValue: typeof v === "number" ? { numberValue: v } : typeof v === "boolean" ? { boolValue: v } : { stringValue: v },
});

/**
 * Agrega filas al final y cambia celdas sueltas de una hoja en un único `spreadsheets.batchUpdate`, que Sheets
 * aplica entero o nada. `stringValue` se guarda como texto: nunca se interpreta como fórmula ni fecha (AD-13).
 * `celdas` usa índices desde 0 (fila 0 = encabezado).
 */
export async function agregarYCambiar(
  hoja: NombreHoja,
  filas: (string | number | boolean)[][],
  celdas: { fila: number; columna: number; valor: string | number | boolean }[],
): Promise<void> {
  const sheetId = (await sheetIds())[hoja];
  if (sheetId === undefined) throw new Error(`no existe la hoja ${hoja}`);
  const requests: sheets_v4.Schema$Request[] = [
    ...celdas.map((c) => ({
      updateCells: { start: { sheetId, rowIndex: c.fila, columnIndex: c.columna }, rows: [{ values: [valorCelda(c.valor)] }], fields: "userEnteredValue" },
    })),
    ...(filas.length ? [{ appendCells: { sheetId, rows: filas.map((f) => ({ values: f.map(valorCelda) })), fields: "userEnteredValue" } }] : []),
  ];
  if (!requests.length) return;
  await sheets().spreadsheets.batchUpdate({ spreadsheetId: env().GOOGLE_SHEET_ID, requestBody: { requests } }, ESCRITURA);
}

/** Letra de columna (1 → A, 27 → AA). */
export function letra(n: number): string {
  let s = "";
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
