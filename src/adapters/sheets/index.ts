// Google Sheets adapter: implements the menu, config, schedules and bookings ports.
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

const sheets = () => withFallback<PublicSheets>(readPublicSheets, "public-sheets");
const bookingSheets = () => withFallback<BookingSheets>(readBookingSheets, "booking-sheets");
const unavailable = fail("service_unavailable" as const);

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
 * Reservas and Bloqueos from the last uncached read: the one from the same operation, under the lock (AD-3).
 * Writes find the row by `id` with this read and re-read only the `id` cell before writing (AD-14), so
 * the re-read is a short call that fits in the lock budget. Only for use under the lock:
 * the lock is single, so there are never two operations using it at once.
 */
let last: { Reservas: SheetValues; Bloqueos: SheetValues } | null = null;

async function valuesOf(sheet: "Reservas" | "Bloqueos"): Promise<SheetValues> {
  return last?.[sheet] ?? (await batchGet([sheet]))[sheet];
}

/** Row (1 = header) of the id per the last read, confirmed by re-reading its `id` cell. null: missing or moved. */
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
      log({ event: "sheets_read_failed", error });
      return unavailable;
    }
  },

  async readForWrite() {
    try {
      // The Bloqueos sheetId (for writeClosures) is fetched once per process, along with the read.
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
      log({ event: "sheets_read_failed", error });
      return unavailable;
    }
  },

  async addBooking(r) {
    try {
      const header = (await valuesOf("Reservas"))[0] ?? [];
      const missing = missingColumns("Reservas", header);
      if (missing.length) {
        log({ event: "sheets_bookings_not_migrated", missing });
        return unavailable;
      }
      await addRow("Reservas", orderRow(header, bookingToCells(r)));
      return ok(null);
    } catch (error) {
      log({ event: "sheets_write_failed", bookingId: r.id, error });
      return unavailable;
    }
  },

  async updateBooking(id, changes) {
    try {
      const values = await valuesOf("Reservas");
      const header = values[0] ?? [];
      const cells = Object.entries(changesToCells(changes)).map(([name, value]) => {
        const col = column(header, name);
        if (col < 0) throw new Error(`column ${name} is missing`);
        return { col, value };
      });
      if (!cells.length) return ok(null);
      // The row is found by id and the column by header; the id cell is re-read before writing (AD-14).
      const row = await confirmedRow("Reservas", values, id);
      if (row === null) {
        log({ event: "sheets_row_not_found", bookingId: id });
        return unavailable;
      }
      await writeCells("Reservas", cells.map((c) => ({ a1: `${letter(c.col + 1)}${row}`, value: c.value })));
      return ok(null);
    } catch (error) {
      log({ event: "sheets_write_failed", bookingId: id, error });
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
        log({ event: "sheets_closures_not_migrated", missing });
        return unavailable;
      }
      const statusCol = column(header, "estado");
      const colId = column(header, "id");
      const rows = revoke.map((id) => rowOfId(values, id));
      if (rows.some((f) => f === null)) return unavailable;
      // A single re-read for all the id cells (AD-14) and a single write for everything (AD-19).
      const current = await rereadCells("Bloqueos", rows.map((f) => `${letter(colId + 1)}${f}`));
      if (current.some((v, i) => v !== revoke[i])) {
        log({ event: "sheets_row_not_found", sheet: "Bloqueos" });
        return unavailable;
      }
      await addAndChange(
        "Bloqueos",
        add.map((b) => orderRow(header, closureToCells(b))),
        rows.map((f) => ({ row: (f as number) - 1, column: statusCol, value: "anulado" })),
      );
      return ok(null);
    } catch (error) {
      log({ event: "sheets_write_failed", sheet: "Bloqueos", error });
      return unavailable;
    }
  },
};
