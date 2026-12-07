// Datos de prueba de reservas: las mesas, horarios y config de spreadsheet.json (datos de lanzamiento).
import spreadsheet from "@/adapters/local/spreadsheet.json";
import { parseConfig, parseSchedules, parseTables, type SheetValues } from "@/adapters/sheets/parsers";
import { buildConfig } from "@/features/config/service";
import type { Closure, Table, Booking } from "./types";

const sheets = spreadsheet as unknown as Record<string, SheetValues>;
export const TABLES = parseTables(sheets.Mesas).rows;
export const SCHEDULES = parseSchedules(sheets.Horarios).rows;
export const CONFIG = buildConfig(parseConfig(sheets.Config).rows);

/** Una mesa larga compartida de 8 lugares, que admite de 1 a 4 por reserva web. */
export const SHARED: Table = { id: "9", name: "Mesa larga", order: 9, minPartySize: 1, maxPartySize: 8, shared: true, web: true, active: true, photo: "salon" };

let n = 0;
export function booking(p: Partial<Booking> = {}): Booking {
  n += 1;
  return {
    id: `R${String(n).padStart(25, "0")}`,
    date: "2026-11-27",
    time: "20:00",
    partySize: 2,
    name: "Dupont",
    phone: "+33612345678",
    email: "dupont@example.com",
    locale: "fr",
    tableId: "1",
    shared: false,
    forced: false,
    status: "confirmada",
    source: "web",
    createdAt: "2026-11-25T12:00:00.000Z",
    updatedAt: "2026-11-25T12:00:00.000Z",
    ...p,
  };
}

export const closure = (b: Partial<Closure>): Closure => ({ id: "B1", from: "2026-11-27", to: "2026-11-27", status: "activo", ...b });
