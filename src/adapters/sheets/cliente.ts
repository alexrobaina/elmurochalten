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

/** Letra de columna (1 → A, 27 → AA). */
export function letra(n: number): string {
  let s = "";
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
