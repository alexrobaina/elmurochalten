// Adaptador de Google Sheets: implementa los puertos de carta, config, horarios y reservas.
import type { MenuRepo } from "@/features/menu/port";
import type { ConfigRepo } from "@/features/config/port";
import type { SchedulesRepo, BookingsRepo } from "@/features/bookings/port";
import { log } from "@/lib/log";
import { fail, ok } from "@/lib/result";
import { addRow, addAndChange, batchGet, writeCells, letter, rereadCells, sheetIds } from "./client";
import { WRITE_SHEETS, readPublicSheets, readBookingSheets, type PublicSheets, type BookingSheets } from "./cached-reads";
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
} from "./parsers";
import { withFallback } from "./fallback";
import { column, missingColumns, rowOfId, orderRow } from "./rows";

const sheets = () => withFallback<PublicSheets>(readPublicSheets, "hojas-publicas");
const bookingSheets = () => withFallback<BookingSheets>(readBookingSheets, "hojas-reservas");
const unavailable = fail("servicio_no_disponible" as const);

export const menuRepo: MenuRepo = {
  async readMenu() {
    const h = await sheets();
    if (!h) return unavailable;
    return ok({ sections: parseSections(h.Secciones).rows, dishes: parseMenu(h.Carta).rows });
  },
};

export const configRepo: ConfigRepo = {
  async readConfig() {
    const h = await sheets();
    return h ? ok(parseConfig(h.Config).rows) : unavailable;
  },
};

export const schedulesRepo: SchedulesRepo = {
  async readSchedules() {
    const h = await sheets();
    return h ? ok(parseSchedules(h.Horarios).rows) : unavailable;
  },
};

/**
 * Reservas y Bloqueos de la última lectura sin caché: la de la misma operación, bajo el candado (AD-3). Las
 * escrituras ubican la fila por `id` con esta lectura y releen solo la celda `id` antes de escribir (AD-14), así
 * la relectura es una llamada corta que entra en el presupuesto del candado. Solo para usar bajo el candado:
 * el candado es único, así que nunca hay dos operaciones usándola a la vez.
 */
let last: { Reservas: SheetValues; Bloqueos: SheetValues } | null = null;

async function valuesOf(sheet: "Reservas" | "Bloqueos"): Promise<SheetValues> {
  return last?.[sheet] ?? (await batchGet([sheet]))[sheet];
}

/** Fila (1 = encabezado) del id según la última lectura, confirmada releyendo su celda `id`. null: no está o se movió. */
async function confirmedRow(sheet: "Reservas" | "Bloqueos", values: SheetValues, id: string): Promise<number | null> {
  const row = rowOfId(values, id);
  if (row === null) return null;
  const colId = column(values[0] ?? [], "id");
  const [current] = await rereadCells(sheet, [`${letter(colId + 1)}${row}`]);
  return current === id ? row : null;
}

export const bookingsRepo: BookingsRepo = {
  async readSnapshot() {
    try {
      const [p, r] = await Promise.all([sheets(), bookingSheets()]);
      if (!p || !r) return unavailable;
      const reads = {
        sections: parseSections(p.Secciones),
        menu: parseMenu(p.Carta),
        schedules: parseSchedules(p.Horarios),
        config: parseConfig(p.Config),
        tables: parseTables(p.Mesas),
        bookings: parseBookings(r.Reservas),
        closures: parseClosures(r.Bloqueos),
      };
      return ok({
        tables: reads.tables.rows,
        bookings: reads.bookings.rows,
        closures: reads.closures.rows,
        problems: Object.values(reads).flatMap((l) => l.problems),
      });
    } catch (error) {
      log({ event: "sheets_lectura_fallida", error });
      return unavailable;
    }
  },

  async readForWrite() {
    try {
      // El sheetId de Bloqueos (para writeClosures) se pide una vez por proceso, junto con la lectura.
      const [h] = await Promise.all([batchGet(WRITE_SHEETS), sheetIds().catch(() => null)]);
      last = { Reservas: h.Reservas, Bloqueos: h.Bloqueos };
      const l = {
        bookings: parseBookings(h.Reservas),
        closures: parseClosures(h.Bloqueos),
        schedules: parseSchedules(h.Horarios),
        tables: parseTables(h.Mesas),
        config: parseConfig(h.Config),
      };
      return ok({
        bookings: l.bookings.rows,
        closures: l.closures.rows,
        schedules: l.schedules.rows,
        tables: l.tables.rows,
        config: l.config.rows,
        problems: Object.values(l).flatMap((x) => x.problems),
      });
    } catch (error) {
      last = null;
      log({ event: "sheets_lectura_fallida", error });
      return unavailable;
    }
  },

  async addBooking(r) {
    try {
      const header = (await valuesOf("Reservas"))[0] ?? [];
      const missing = missingColumns("Reservas", header);
      if (missing.length) {
        log({ event: "sheets_reservas_sin_migrar", missing });
        return unavailable;
      }
      await addRow("Reservas", orderRow(header, bookingToCells(r)));
      return ok(null);
    } catch (error) {
      log({ event: "sheets_escritura_fallida", bookingId: r.id, error });
      return unavailable;
    }
  },

  async updateBooking(id, changes) {
    try {
      const values = await valuesOf("Reservas");
      const header = values[0] ?? [];
      const cells = Object.entries(changesToCells(changes)).map(([name, value]) => {
        const col = column(header, name);
        if (col < 0) throw new Error(`falta la columna ${name}`);
        return { col, value };
      });
      if (!cells.length) return ok(null);
      // La fila se ubica por id y la columna por encabezado; antes de escribir se relee la celda id (AD-14).
      const row = await confirmedRow("Reservas", values, id);
      if (row === null) {
        log({ event: "sheets_fila_no_encontrada", bookingId: id });
        return unavailable;
      }
      await writeCells("Reservas", cells.map((c) => ({ a1: `${letter(c.col + 1)}${row}`, value: c.value })));
      return ok(null);
    } catch (error) {
      log({ event: "sheets_escritura_fallida", bookingId: id, error });
      return unavailable;
    }
  },

  addClosure(b) {
    return this.writeClosures({ add: [b] });
  },

  updateClosure(id, { status }) {
    return status === "anulado" ? this.writeClosures({ revoke: [id] }) : Promise.resolve(unavailable);
  },

  async writeClosures({ add = [], revoke = [] }) {
    try {
      const values = await valuesOf("Bloqueos");
      const header = values[0] ?? [];
      const missing = missingColumns("Bloqueos", header);
      if (missing.length) {
        log({ event: "sheets_bloqueos_sin_migrar", missing });
        return unavailable;
      }
      const statusCol = column(header, "estado");
      const colId = column(header, "id");
      const rows = revoke.map((id) => rowOfId(values, id));
      if (rows.some((f) => f === null)) return unavailable;
      // Una sola relectura para todas las celdas id (AD-14) y una sola escritura para todo (AD-19).
      const current = await rereadCells("Bloqueos", rows.map((f) => `${letter(colId + 1)}${f}`));
      if (current.some((v, i) => v !== revoke[i])) {
        log({ event: "sheets_fila_no_encontrada", sheet: "Bloqueos" });
        return unavailable;
      }
      await addAndChange(
        "Bloqueos",
        add.map((b) => orderRow(header, closureToCells(b))),
        rows.map((f) => ({ row: (f as number) - 1, column: statusCol, value: "anulado" })),
      );
      return ok(null);
    } catch (error) {
      log({ event: "sheets_escritura_fallida", sheet: "Bloqueos", error });
      return unavailable;
    }
  },
};
