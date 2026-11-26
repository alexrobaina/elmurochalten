// Cliente de la service account. Único lugar que importa googleapis (AD-1).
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
    scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"],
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
