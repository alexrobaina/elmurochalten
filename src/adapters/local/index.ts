// Adaptador local: los mismos puertos con datos de ejemplo, solo para desarrollo y tests (AD-1).
// Las filas tienen la forma de la planilla y pasan por los mismos parsers que el adaptador de Sheets.
// Reservas y Bloqueos viven en memoria: se escriben como filas de celdas, igual que en la planilla, y se
// pierden al reiniciar el servidor. Nunca se toca una planilla real.
import type { MenuRepo } from "@/features/menu/port";
import type { ConfigRepo } from "@/features/config/port";
import type { SchedulesRepo, BookingsRepo } from "@/features/bookings/port";
import { fail, ok } from "@/lib/result";
import {
  closureToCells,
  changesToCells,
  parseClosures,
  parseMenu,
  parseConfig,
  parseSchedules,
  parseTables,
  parseBookings,
  parseSections,
  bookingToCells,
  type SheetValues,
} from "@/adapters/sheets/parsers";
import { column, rowOfId, orderRow } from "@/adapters/sheets/rows";
import spreadsheet from "./spreadsheet.json";
import { panelSamples } from "./samples";

type SheetName = "Secciones" | "Carta" | "Horarios" | "Mesas" | "Config" | "Reservas" | "Bloqueos";
const sheets = spreadsheet as unknown as Record<SheetName, SheetValues>;

const copy = (v: SheetValues): SheetValues => v.map((f) => [...f]);
// En globalThis: Next puede cargar este módulo más de una vez (una por ruta o por recarga en desarrollo) y
// todas tienen que ver las mismas reservas.
const global = globalThis as typeof globalThis & { __elMuroLocal?: { Reservas: SheetValues; Bloqueos: SheetValues } };
// Fuera de los tests se siembran reservas y bloqueos de ejemplo relativos a hoy, para recorrer el panel
// (src/adapters/local/samples.ts). Los tests arrancan con las hojas vacías de spreadsheet.json.
const memory = (global.__elMuroLocal ??= process.env.VITEST
  ? { Reservas: copy(sheets.Reservas), Bloqueos: copy(sheets.Bloqueos) }
  : panelSamples(sheets.Reservas[0], sheets.Bloqueos[0], new Date()));
const unavailable = fail("servicio_no_disponible" as const);

/** Vuelve Reservas y Bloqueos al estado de spreadsheet.json, o a las filas dadas (tests). */
export function resetLocal(rows: { Reservas?: SheetValues; Bloqueos?: SheetValues } = {}) {
  memory.Reservas = copy(rows.Reservas ?? sheets.Reservas);
  memory.Bloqueos = copy(rows.Bloqueos ?? sheets.Bloqueos);
}

export const menuRepo: MenuRepo = {
  async readMenu() {
    return ok({ sections: parseSections(sheets.Secciones).rows, dishes: parseMenu(sheets.Carta).rows });
  },
};

export const configRepo: ConfigRepo = {
  async readConfig() {
    return ok(parseConfig(sheets.Config).rows);
  },
};

export const schedulesRepo: SchedulesRepo = {
  async readSchedules() {
    return ok(parseSchedules(sheets.Horarios).rows);
  },
};

const publicProblems = () =>
  [parseSections(sheets.Secciones), parseMenu(sheets.Carta), parseSchedules(sheets.Horarios), parseConfig(sheets.Config), parseTables(sheets.Mesas)].flatMap(
    (l) => l.problems,
  );

export const bookingsRepo: BookingsRepo = {
  async readSnapshot() {
    const bookings = parseBookings(memory.Reservas);
    const closures = parseClosures(memory.Bloqueos);
    return ok({
      tables: parseTables(sheets.Mesas).rows,
      bookings: bookings.rows,
      closures: closures.rows,
      problems: [...publicProblems(), ...bookings.problems, ...closures.problems],
    });
  },

  async readForWrite() {
    const bookings = parseBookings(memory.Reservas);
    const closures = parseClosures(memory.Bloqueos);
    return ok({
      bookings: bookings.rows,
      closures: closures.rows,
      schedules: parseSchedules(sheets.Horarios).rows,
      tables: parseTables(sheets.Mesas).rows,
      config: parseConfig(sheets.Config).rows,
      problems: [...publicProblems(), ...bookings.problems, ...closures.problems],
    });
  },

  async addBooking(r) {
    memory.Reservas.push(orderRow(memory.Reservas[0], bookingToCells(r)));
    return ok(null);
  },

  async updateBooking(id, changes) {
    const row = rowOfId(memory.Reservas, id);
    if (row === null) return unavailable;
    for (const [name, value] of Object.entries(changesToCells(changes))) {
      const col = column(memory.Reservas[0], name);
      if (col < 0) return unavailable;
      memory.Reservas[row - 1][col] = value;
    }
    return ok(null);
  },

  addClosure(b) {
    return this.writeClosures({ add: [b] });
  },

  updateClosure(id, { status }) {
    return status === "anulado" ? this.writeClosures({ revoke: [id] }) : Promise.resolve(unavailable);
  },

  async writeClosures({ add = [], revoke = [] }) {
    const header = memory.Bloqueos[0];
    const rows = revoke.map((id) => rowOfId(memory.Bloqueos, id));
    if (rows.some((f) => f === null)) return unavailable;
    // Todo o nada, como el batchUpdate de Sheets.
    const statusCol = column(header, "estado");
    for (const f of rows) memory.Bloqueos[(f as number) - 1][statusCol] = "anulado";
    for (const b of add) memory.Bloqueos.push(orderRow(header, closureToCells(b)));
    return ok(null);
  },
};
