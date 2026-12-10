// Google Sheets adapter: implements the menu, menu writer, texts, texts writer, settings writer, config, schedules and
// bookings ports.
import type { MenuKind, MenuRepo, MenuWriter } from "@/features/menu/port";
import type { TextCells, TextRow, TextsReadError, TextsRepo, TextsWriter } from "@/features/texts/port";
import type { ScheduleKey, SettingsCells, SettingsWriter, StillTime } from "@/features/settings/port";
import type { ConfigRepo } from "@/features/config/port";
import type { SchedulesRepo, BookingsRepo } from "@/features/bookings/port";
import { log } from "@/lib/log";
import { fail, ok } from "@/lib/result";
import { addRow, addAndChange, batchGet, deleteRow, deleteRows, writeCells, letter, readRanges, rereadCells, sheetIds, isMissingSheet } from "./client";
import { WRITE_SHEETS, readPublicSheets, readBookingSheets, readTextSheet, type PublicSheets, type BookingSheets, type TextSheetRead } from "./cached-reads";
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
  parseTexts,
  textCellsToSheet,
  scheduleKey,
  settingsCellsToSheet,
  type Cell,
  type SheetValues,
} from "./parsers";
import { withFallback } from "./fallback";
import { column, fitCells, missingColumns, missingTextColumns, nextFreeRow, rowOfId, orderRow } from "./rows";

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
      const fit = fitCells(header, cells);
      if (!fit.ok) return fail("sheet_missing" as const);
      const target = columnsFor(sheet, header, fit.cells);
      const row = nextFreeRow(values);
      if (row > values.length) {
        // No empty template rows left: appended at the end.
        await addRow(sheet, orderRow(header, menuCellsToSheet(fit.cells)));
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
      const fits = changes.map((c) => fitCells(header, c.cells));
      if (fits.some((f) => !f.ok)) return fail("sheet_missing" as const);
      const targets = fits.map((f) => columnsFor(sheet, header, f.ok ? f.cells : {}));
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

// ── Site texts (AD-21, part 2) ────────────────────────────────────────────────────────────────────────

/** Textos values → rows. A tab missing a column counts as not migrated: the site keeps the code texts. */
function textsOf(values: SheetValues): { ok: true; data: TextRow[] } | { ok: false; error: TextsReadError } {
  const missing = missingTextColumns(values[0] ?? []);
  if (missing.length) {
    log({ event: "sheets_texts_not_migrated", missing });
    return fail("sheet_missing");
  }
  return ok(parseTexts(values).rows);
}

const textSheet = () => withFallback<TextSheetRead>(readTextSheet, "text-sheet");

export const textsRepo: TextsRepo = {
  async readTexts() {
    try {
      const r = await textSheet();
      if (!r) return unavailable;
      if ("missing" in r) return fail("sheet_missing");
      return textsOf(r.values);
    } catch (error) {
      // Never to the site: it falls back to the code texts (AD-21).
      log({ event: "sheets_texts_read_failed", error });
      return unavailable;
    }
  },
};

/** Textos from the last uncached read, under the `textos` lock (single per environment, like `lastMenu`). */
let lastTexts: SheetValues | null = null;

export const textsWriter: TextsWriter = {
  async readForWrite() {
    try {
      // The sheetId (for appending rows in the same call as the changes) is fetched once per process, with the read.
      const [h] = await Promise.all([batchGet(["Textos"] as const), sheetIds().catch(() => null)]);
      const r = textsOf(h.Textos);
      lastTexts = r.ok ? h.Textos : null;
      return r;
    } catch (error) {
      lastTexts = null;
      if (isMissingSheet(error)) {
        log({ event: "sheets_texts_missing" });
        return fail("sheet_missing");
      }
      log({ event: "sheets_read_failed", sheet: "Textos", error });
      return unavailable;
    }
  },

  async upsertRows(changes) {
    try {
      const values = lastTexts ?? (await batchGet(["Textos"] as const)).Textos;
      const header = values[0] ?? [];
      if (missingTextColumns(header).length) return unavailable;
      // A newer locale's column the tab doesn't have yet (not migrated): empty cells are skipped, a text can't be stored.
      const fits = changes.map((c) => fitCells(header, c.cells));
      if (fits.some((f) => !f.ok)) return fail("sheet_missing" as const);
      changes = changes.map((c, i) => ({ ...c, cells: (fits[i] as { cells: TextCells }).cells }));
      const keyCol = column(header, "clave");
      const keyLetter = letter(keyCol + 1);
      // Rows by `clave`, confirmed by re-reading those cells (AD-14); if someone moved rows, the column is read again.
      let rows = changes.map((c) => rowOfId(values, c.key, "clave"));
      const known = rows.flatMap((r, i) => (r === null ? [] : [{ r, key: changes[i].key }]));
      if (known.length) {
        const current = await rereadCells("Textos", known.map((k) => `${keyLetter}${k.r}`));
        if (current.some((v, i) => v !== known[i].key)) {
          log({ event: "sheets_texts_rows_moved" });
          const [keyColumn] = await readRanges([`'Textos'!${keyLetter}:${keyLetter}`]);
          rows = changes.map((c) => {
            const i = keyColumn.findIndex((cell, j) => j > 0 && String(cell?.[0] ?? "").trim() === c.key);
            return i < 0 ? null : i + 1;
          });
        }
      }
      const updates = changes.flatMap((c, i) => {
        const row = rows[i];
        if (row === null) return [];
        return Object.entries(textCellsToSheet(c.cells)).map(([name, value]) => {
          const col = column(header, name);
          if (col < 0) throw new Error(`column ${name} is missing in Textos`);
          return { row, col, value };
        });
      });
      // A key with no row yet: a new row with its key and these cells (the rest empty = the code text).
      const added = changes.filter((_, i) => rows[i] === null).map((c) => orderRow(header, { ...textCellsToSheet(c.cells), clave: c.key }));
      if (!added.length) {
        await writeCells("Textos", updates.map((u) => ({ a1: `${letter(u.col + 1)}${u.row}`, value: u.value })));
      } else {
        // Appended rows and changed cells in one all-or-nothing call (0-based: row 0 is the header).
        await addAndChange("Textos", added, updates.map((u) => ({ row: u.row - 1, column: u.col, value: u.value })));
      }
      return ok(null);
    } catch (error) {
      log({ event: "sheets_write_failed", sheet: "Textos", error });
      return unavailable;
    }
  },
};

// ── Horarios, Mesas and Config from the panel's Ajustes (AD-21, part 3b) ─────────────────────────────────

type SettingsSheet = "Horarios" | "Mesas" | "Config";
const SETTINGS_SHEETS = ["Horarios", "Mesas", "Config"] as const satisfies readonly SettingsSheet[];

/**
 * Horarios, Mesas and Config from the last uncached read, under the `reservas` lock (single per environment, like `last`
 * for bookings). Only valid after `readForWrite` in the same locked operation: writes find rows with it and re-read only
 * their identity cells.
 */
let lastSettings: Record<SettingsSheet, SheetValues> | null = null;

async function settingsValuesOf(sheet: SettingsSheet): Promise<SheetValues> {
  return lastSettings?.[sheet] ?? (await batchGet([sheet]))[sheet];
}

const cellText = (c: Cell) => String(c ?? "").trim();

/** A row's identity: its columns and how their cells make the key (Horarios: day + time, as the parser reads them). */
const IDENTITY: Record<SettingsSheet, { columns: string[]; keyOf: (cells: Cell[]) => string | null }> = {
  Horarios: { columns: ["dia_semana", "hora"], keyOf: ([day, time]) => scheduleKey(day, time) },
  Mesas: { columns: ["id"], keyOf: ([id]) => cellText(id) || null },
  Config: { columns: ["clave"], keyOf: ([key]) => cellText(key) || null },
};

const scheduleKeyText = (k: ScheduleKey) => `${k.weekday}|${k.time}`;

/**
 * Rows (1 = header) of each key in these values. Horarios: every row with that day + time (typed twice, both count);
 * Mesas and Config: the first one, the one the parser keeps.
 */
function rowsOfKeys(sheet: SettingsSheet, values: SheetValues, keys: string[]): number[][] {
  const { columns, keyOf } = IDENTITY[sheet];
  const cols = columns.map((c) => column(values[0] ?? [], c));
  if (cols.some((c) => c < 0)) throw new Error(`${sheet} lacks ${columns.join(", ")}`);
  const found = new Map<string, number[]>();
  for (let i = 1; i < values.length; i++) {
    const k = keyOf(cols.map((c) => values[i]?.[c]));
    if (k === null) continue;
    const rows = found.get(k) ?? [];
    if (sheet === "Horarios" || !rows.length) found.set(k, [...rows, i + 1]);
  }
  return keys.map((k) => found.get(k) ?? []);
}

/**
 * Rows of those keys, confirmed by re-reading their identity cells just before writing (AD-14). If someone moved rows
 * meanwhile, the identity columns are read again (short timeout) and the rows located there; then, if the lock's budget
 * no longer has room for the write, `null`. An empty list: that key is no longer in the sheet.
 */
async function confirmedSettingsRows(sheet: SettingsSheet, values: SheetValues, keys: string[], stillTime?: StillTime): Promise<number[][] | null> {
  const { columns, keyOf } = IDENTITY[sheet];
  const letters = columns.map((c) => letter(column(values[0] ?? [], c) + 1));
  const rows = rowsOfKeys(sheet, values, keys);
  const known = rows.flatMap((rs, i) => rs.map((r) => ({ r, key: keys[i] })));
  if (!known.length) return rows;
  const reread = await rereadCells(sheet, known.flatMap((k) => letters.map((l) => `${l}${k.r}`)));
  if (known.every((k, i) => keyOf(letters.map((_, j) => reread[i * letters.length + j])) === k.key)) return rows;
  log({ event: "sheets_settings_rows_moved", sheet });
  const fresh = await readRanges(letters.map((l) => `'${sheet}'!${l}:${l}`), true);
  if (stillTime && !stillTime()) {
    log({ event: "sheets_settings_no_time", sheet });
    return null;
  }
  const height = Math.max(...fresh.map((c) => c.length));
  const rebuilt: SheetValues = [columns, ...Array.from({ length: height - 1 }, (_, i) => fresh.map((c) => c[i + 1]?.[0] ?? ""))];
  return rowsOfKeys(sheet, rebuilt, keys);
}

/** Each cell with its column index; throws if the sheet lacks one (it needs `npm run sheet-template -- --migrate`). */
function settingsColumns(sheet: SettingsSheet, header: unknown[], cells: SettingsCells, structured = false) {
  return Object.entries(settingsCellsToSheet(cells, structured)).map(([name, value]) => {
    const col = column(header, name);
    if (col < 0) throw new Error(`column ${name} is missing in ${sheet}`);
    return { col, value };
  });
}

/** Changes cells of the rows found by key, all in one write. not_found: a key is no longer in the sheet. */
async function updateSettingsRows(sheet: "Horarios" | "Mesas", changes: { key: string; cells: SettingsCells }[], stillTime?: StillTime) {
  try {
    const values = await settingsValuesOf(sheet);
    const header = values[0] ?? [];
    const targets = changes.map((c) => settingsColumns(sheet, header, c.cells));
    const rows = await confirmedSettingsRows(sheet, values, changes.map((c) => c.key), stillTime);
    if (!rows) return unavailable;
    if (rows.some((r) => !r.length)) return fail("not_found" as const);
    await writeCells(sheet, targets.flatMap((cells, i) => rows[i].flatMap((row) => cells.map((c) => ({ a1: `${letter(c.col + 1)}${row}`, value: c.value })))));
    return ok(null);
  } catch (error) {
    log({ event: "sheets_write_failed", sheet, error });
    return unavailable;
  }
}

/** A new row: in the first empty template row (only checkboxes), its first identity cell re-read first; else appended. */
async function addSettingsRow(sheet: "Horarios" | "Mesas", cells: SettingsCells) {
  try {
    const values = await settingsValuesOf(sheet);
    const header = values[0] ?? [];
    const target = settingsColumns(sheet, header, cells);
    const row = nextFreeRow(values);
    if (row > values.length) {
      await addRow(sheet, orderRow(header, settingsCellsToSheet(cells)));
      return ok(null);
    }
    const [current] = await rereadCells(sheet, [`${letter(column(header, IDENTITY[sheet].columns[0]) + 1)}${row}`]);
    if (current !== "") {
      log({ event: "sheets_settings_row_taken", sheet });
      return unavailable;
    }
    await writeCells(sheet, target.map((c) => ({ a1: `${letter(c.col + 1)}${row}`, value: c.value })));
    return ok(null);
  } catch (error) {
    log({ event: "sheets_write_failed", sheet, error });
    return unavailable;
  }
}

export const settingsWriter: SettingsWriter = {
  async readForWrite() {
    try {
      // The sheetIds (for deleting a time and appending Config rows) are fetched once per process, with the read.
      const [h] = await Promise.all([batchGet(SETTINGS_SHEETS), sheetIds().catch(() => null)]);
      lastSettings = h;
      const idCol = column(h.Mesas[0] ?? [], "id");
      const dayCol = column(h.Horarios[0] ?? [], "dia_semana");
      const timeCol = column(h.Horarios[0] ?? [], "hora");
      return ok({
        schedules: parseSchedules(h.Horarios).rows,
        tables: parseTables(h.Mesas).rows,
        tableIds: idCol < 0 ? [] : h.Mesas.slice(1).map((r) => cellText(r?.[idCol])).filter(Boolean),
        scheduleKeys: dayCol < 0 || timeCol < 0 ? [] : h.Horarios.slice(1).flatMap((r) => scheduleKey(r?.[dayCol], r?.[timeCol]) ?? []),
        config: parseConfig(h.Config).rows,
      });
    } catch (error) {
      lastSettings = null;
      log({ event: "sheets_read_failed", sheets: SETTINGS_SHEETS, error });
      return unavailable;
    }
  },

  updateSchedules(changes, stillTime) {
    return updateSettingsRows("Horarios", changes.map((c) => ({ key: scheduleKeyText(c.key), cells: c.cells })), stillTime);
  },

  addSchedule(cells) {
    return addSettingsRow("Horarios", cells);
  },

  async deleteSchedule(key, stillTime) {
    try {
      const values = await settingsValuesOf("Horarios");
      const found = await confirmedSettingsRows("Horarios", values, [scheduleKeyText(key)], stillTime);
      if (!found) return unavailable;
      if (!found[0].length) return fail("not_found" as const);
      // Every row with that day + time (typed twice), in one call from the bottom up.
      await deleteRows("Horarios", found[0]);
      return ok(null);
    } catch (error) {
      log({ event: "sheets_write_failed", sheet: "Horarios", error });
      return unavailable;
    }
  },

  updateTables(changes, stillTime) {
    return updateSettingsRows("Mesas", changes.map((c) => ({ key: c.id, cells: c.cells })), stillTime);
  },

  addTable(cells) {
    return addSettingsRow("Mesas", cells);
  },

  async upsertConfig(changes, stillTime) {
    try {
      const values = await settingsValuesOf("Config");
      const header = values[0] ?? [];
      const valueOf = (c: { key: string; value: string | number }) => settingsCellsToSheet({ valor: c.value }, c.key === "whatsapp").valor;
      const valueCol = column(header, "valor");
      if (valueCol < 0 || column(header, "clave") < 0) throw new Error("Config lacks clave or valor");
      const found = await confirmedSettingsRows("Config", values, changes.map((c) => c.key), stillTime);
      if (!found) return unavailable;
      const rows = found.map((r) => r[0] ?? null);
      const updates = changes.flatMap((c, i) => (rows[i] === null ? [] : [{ row: rows[i] as number, value: valueOf(c) }]));
      const added = changes.filter((_, i) => rows[i] === null).map((c) => orderRow(header, { clave: c.key, valor: valueOf(c) }));
      if (!added.length) await writeCells("Config", updates.map((u) => ({ a1: `${letter(valueCol + 1)}${u.row}`, value: u.value })));
      // Appended rows and changed cells in one all-or-nothing call (0-based: row 0 is the header).
      else await addAndChange("Config", added, updates.map((u) => ({ row: u.row - 1, column: valueCol, value: u.value })));
      return ok(null);
    } catch (error) {
      log({ event: "sheets_write_failed", sheet: "Config", error });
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
