// Google Sheets adapter: implements the menu, menu writer, config, schedules and bookings ports.
import type { MenuKind, MenuRepo, MenuWriter } from "@/features/menu/port";
import type { ConfigRepo } from "@/features/config/port";
import type { SchedulesRepo, BookingsRepo } from "@/features/bookings/port";
import { log } from "@/lib/log";
import { fail, ok } from "@/lib/result";
import { addRow, addAndChange, batchGet, deleteRow, writeCells, letter, readRanges, rereadCells, sheetIds } from "./client";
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
  menuCellsToSheet,
  type SheetValues,
} from "./parsers";
import { withFallback } from "./fallback";
import { column, missingColumns, nextFreeRow, rowOfId, orderRow } from "./rows";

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

// ── Menu writes from the panel (AD-21) ────────────────────────────────────────────────────────────────

const MENU_SHEET = { section: "Secciones", dish: "Carta" } as const satisfies Record<MenuKind, "Secciones" | "Carta">;
type MenuSheet = (typeof MENU_SHEET)[MenuKind];

/**
 * Secciones and Carta from the last uncached read, under the `carta` lock (single per environment, like `last` for
 * bookings). Writes find rows with it and re-read only the `id` cells.
 */
let lastMenu: Record<MenuSheet, SheetValues> | null = null;

async function menuValuesOf(sheet: MenuSheet): Promise<SheetValues> {
  return lastMenu?.[sheet] ?? (await batchGet([sheet]))[sheet];
}

/**
 * Rows (1 = header) of those ids, confirmed by re-reading their `id` cells (AD-14). If someone moved rows meanwhile,
 * the `id` column is read again and they are located there. null: an id is no longer in the sheet.
 */
async function confirmedRows(sheet: MenuSheet, values: SheetValues, ids: string[]): Promise<number[] | null> {
  const colId = column(values[0] ?? [], "id");
  if (colId < 0) throw new Error(`${sheet} has no id column`);
  const idLetter = letter(colId + 1);
  const rows = ids.map((id) => rowOfId(values, id));
  if (rows.every((r) => r !== null)) {
    const current = await rereadCells(sheet, rows.map((r) => `${idLetter}${r}`));
    if (current.every((v, i) => v === ids[i])) return rows as number[];
  }
  const [idColumn] = await readRanges([`'${sheet}'!${idLetter}:${idLetter}`]);
  const fresh = ids.map((id) => idColumn.findIndex((c, i) => i > 0 && String(c?.[0] ?? "").trim() === id));
  if (fresh.some((i) => i < 0)) return null;
  log({ event: "sheets_menu_rows_moved", sheet });
  return fresh.map((i) => i + 1);
}

/** Column index of each cell; throws if the sheet lacks one (it needs `npm run sheet-template -- --migrate`). */
function columnsFor(sheet: MenuSheet, header: unknown[], cells: Record<string, unknown>) {
  return Object.entries(menuCellsToSheet(cells as Record<string, string | number | boolean>)).map(([name, value]) => {
    const col = column(header, name);
    if (col < 0) throw new Error(`column ${name} is missing in ${sheet}`);
    return { col, value };
  });
}

export const menuWriter: MenuWriter = {
  async readForWrite() {
    try {
      const h = await batchGet(["Secciones", "Carta"] as const);
      lastMenu = h;
      return ok({ sections: parseSections(h.Secciones).rows, dishes: parseMenu(h.Carta).rows });
    } catch (error) {
      lastMenu = null;
      log({ event: "sheets_read_failed", sheet: "Carta", error });
      return unavailable;
    }
  },

  async addRow(kind, cells) {
    const sheet = MENU_SHEET[kind];
    try {
      const values = await menuValuesOf(sheet);
      const header = values[0] ?? [];
      const target = columnsFor(sheet, header, cells);
      const row = nextFreeRow(values);
      if (row > values.length) {
        // No empty template rows left: appended at the end.
        await addRow(sheet, orderRow(header, menuCellsToSheet(cells)));
        return ok(null);
      }
      // An empty template row (only checkboxes): its `id` is re-read first so nobody's row is overwritten (AD-14).
      const colId = column(header, "id");
      const [current] = await rereadCells(sheet, [`${letter(colId + 1)}${row}`]);
      if (current !== "") {
        log({ event: "sheets_menu_row_taken", sheet });
        return unavailable;
      }
      await writeCells(sheet, target.map((c) => ({ a1: `${letter(c.col + 1)}${row}`, value: c.value })));
      return ok(null);
    } catch (error) {
      log({ event: "sheets_write_failed", sheet, error });
      return unavailable;
    }
  },

  async updateRows(kind, changes) {
    const sheet = MENU_SHEET[kind];
    try {
      const values = await menuValuesOf(sheet);
      const header = values[0] ?? [];
      const targets = changes.map((c) => columnsFor(sheet, header, c.cells));
      const rows = await confirmedRows(sheet, values, changes.map((c) => c.id));
      if (!rows) return fail("not_found" as const);
      await writeCells(
        sheet,
        targets.flatMap((cells, i) => cells.map((c) => ({ a1: `${letter(c.col + 1)}${rows[i]}`, value: c.value }))),
      );
      return ok(null);
    } catch (error) {
      log({ event: "sheets_write_failed", sheet, error });
      return unavailable;
    }
  },

  async deleteRow(kind, id) {
    const sheet = MENU_SHEET[kind];
    try {
      const values = await menuValuesOf(sheet);
      const rows = await confirmedRows(sheet, values, [id]);
      if (!rows) return fail("not_found" as const);
      await deleteRow(sheet, rows[0]);
      return ok(null);
    } catch (error) {
      log({ event: "sheets_write_failed", sheet, error });
      return unavailable;
    }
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
