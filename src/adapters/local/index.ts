// Local adapter: the same ports with sample data, for development and tests only (AD-1).
// Rows have the spreadsheet's shape and go through the same parsers as the Sheets adapter.
// Reservas, Bloqueos, Secciones, Carta, Textos, Horarios, Mesas and Config live in memory: they're written as rows of
// cells, just like in the spreadsheet, and are lost when the server restarts. A real spreadsheet is never touched.
import type { MenuKind, MenuRepo, MenuWriter } from "@/features/menu/port";
import type { TextCells, TextsRepo, TextsWriter } from "@/features/texts/port";
import type { ScheduleKey, SettingsCells, SettingsWriter } from "@/features/settings/port";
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
  menuCellsToSheet,
  parseTexts,
  textCellsToSheet,
  scheduleKey,
  settingsCellsToSheet,
  SHEETS,
  type SheetValues,
} from "@/adapters/sheets/parsers";
import { column, fitCells, missingTextColumns, rowOfId, orderRow } from "@/adapters/sheets/rows";
import spreadsheet from "./spreadsheet.json";
import { panelSamples } from "./samples";

type SheetName = "Secciones" | "Carta" | "Horarios" | "Mesas" | "Config" | "Reservas" | "Bloqueos";
const sheets = spreadsheet as unknown as Record<SheetName, SheetValues>;

const copy = (v: SheetValues): SheetValues => v.map((f) => [...f]);

/**
 * LOCAL_IDIOMAS (development only): the sample Config's `idiomas` (AD-9), e.g. "es,en,fr,de,pt,zh,ru,he" to build and
 * look at every language without going through the panel. Never in tests.
 */
function withLocalLocales(config: SheetValues): SheetValues {
  const value = process.env.VITEST ? "" : (process.env.LOCAL_IDIOMAS ?? "").trim();
  if (!value) return config;
  const row = config.findIndex((r) => r[0] === "idiomas");
  if (row > 0) config[row][1] = value;
  else config.push(["idiomas", value]);
  return config;
}
/** `Textos` null: the tab doesn't exist (a spreadsheet not migrated yet; tests use it). */
type Memory = {
  Reservas: SheetValues;
  Bloqueos: SheetValues;
  Secciones: SheetValues;
  Carta: SheetValues;
  Textos: SheetValues | null;
  Horarios: SheetValues;
  Mesas: SheetValues;
  Config: SheetValues;
};
// On globalThis: Next can load this module more than once (per route or per reload in development) and
// all of them must see the same bookings and the same menu.
const global = globalThis as typeof globalThis & { __elMuroLocal?: Partial<Memory> };
// Outside tests, sample bookings and closures relative to today are seeded, to walk through the panel
// (src/adapters/local/samples.ts). Tests start with the empty tabs from spreadsheet.json.
const memory = (global.__elMuroLocal ??= process.env.VITEST
  ? { Reservas: copy(sheets.Reservas), Bloqueos: copy(sheets.Bloqueos) }
  : panelSamples(sheets.Reservas[0], sheets.Bloqueos[0], new Date())) as Memory;
// The menu, editable from the panel (AD-21): a copy of spreadsheet.json (also on a module kept from before this change).
memory.Secciones ??= copy(sheets.Secciones);
memory.Carta ??= copy(sheets.Carta);
// Horarios, Mesas and Config, editable from the panel's Ajustes (AD-21, part 3b).
memory.Horarios ??= copy(sheets.Horarios);
memory.Mesas ??= copy(sheets.Mesas);
memory.Config ??= withLocalLocales(copy(sheets.Config));
// The site texts (AD-21, part 2): an empty Textos tab (header only), so the site shows the code texts.
const emptyTexts = (): SheetValues => [[...SHEETS.Textos]];
if (memory.Textos === undefined) memory.Textos = emptyTexts();
const unavailable = fail("service_unavailable" as const);

/**
 * Resets Reservas, Bloqueos, Secciones, Carta, Horarios, Mesas and Config to the spreadsheet.json state and Textos to an
 * empty tab, or to the given rows (tests; `Textos: null` = no tab).
 */
export function resetLocal(rows: Partial<Memory> = {}) {
  memory.Reservas = copy(rows.Reservas ?? sheets.Reservas);
  memory.Bloqueos = copy(rows.Bloqueos ?? sheets.Bloqueos);
  memory.Secciones = copy(rows.Secciones ?? sheets.Secciones);
  memory.Carta = copy(rows.Carta ?? sheets.Carta);
  memory.Horarios = copy(rows.Horarios ?? sheets.Horarios);
  memory.Mesas = copy(rows.Mesas ?? sheets.Mesas);
  memory.Config = copy(rows.Config ?? sheets.Config);
  memory.Textos = rows.Textos === null ? null : rows.Textos ? copy(rows.Textos) : emptyTexts();
}

/** The in-memory tab (tests read it to check what was written, cell by cell). */
export const localSheet = (name: keyof Memory): SheetValues => memory[name] ?? [];

const readLocalMenu = () => ({ sections: parseSections(memory.Secciones).rows, dishes: parseMenu(memory.Carta).rows });

export const menuRepo: MenuRepo = {
  async readMenu() {
    return ok(readLocalMenu());
  },
};

const MENU_SHEET = { section: "Secciones", dish: "Carta" } as const satisfies Record<MenuKind, keyof Memory>;

export const menuWriter: MenuWriter = {
  async readForWrite() {
    return ok(readLocalMenu());
  },

  async addRow(kind, cells) {
    const values = memory[MENU_SHEET[kind]];
    const fit = fitCells(values[0], cells);
    if (!fit.ok) return fail("sheet_missing" as const);
    if (Object.keys(fit.cells).some((c) => column(values[0], c) < 0)) return unavailable;
    values.push(orderRow(values[0], menuCellsToSheet(fit.cells)));
    return ok(null);
  },

  async updateRows(kind, changes) {
    const values = memory[MENU_SHEET[kind]];
    const rows = changes.map((c) => rowOfId(values, c.id));
    if (rows.some((r) => r === null)) return fail("not_found" as const);
    const fits = changes.map((c) => fitCells(values[0], c.cells));
    if (fits.some((f) => !f.ok)) return fail("sheet_missing" as const);
    // All or nothing, like a single Sheets write.
    const writes = fits.flatMap((f, i) => Object.entries(menuCellsToSheet(f.ok ? f.cells : {})).map(([name, value]) => ({ row: rows[i]! - 1, col: column(values[0], name), value })));
    if (writes.some((w) => w.col < 0)) return unavailable;
    for (const w of writes) values[w.row][w.col] = w.value;
    return ok(null);
  },

  async deleteRow(kind, id) {
    const values = memory[MENU_SHEET[kind]];
    const row = rowOfId(values, id);
    if (row === null) return fail("not_found" as const);
    values.splice(row - 1, 1);
    return ok(null);
  },
};

function readLocalTexts() {
  const values = memory.Textos;
  if (!values || missingTextColumns(values[0] ?? []).length) return fail("sheet_missing" as const);
  return ok(parseTexts(values).rows);
}

export const textsRepo: TextsRepo = {
  async readTexts() {
    return readLocalTexts();
  },
};

export const textsWriter: TextsWriter = {
  async readForWrite() {
    return readLocalTexts();
  },

  async upsertRows(changes) {
    const values = memory.Textos;
    if (!values || missingTextColumns(values[0] ?? []).length) return unavailable;
    const header = values[0];
    // A newer locale's column the tab doesn't have yet: empty cells are skipped, a text can't be stored (sheet_missing).
    const fits = changes.map((c) => fitCells(header, c.cells));
    if (fits.some((f) => !f.ok)) return fail("sheet_missing" as const);
    changes = changes.map((c, i) => ({ ...c, cells: (fits[i] as { cells: TextCells }).cells }));
    // All or nothing, like a single Sheets write.
    const writes = changes.flatMap((c) => {
      const row = rowOfId(values, c.key, "clave");
      return row === null ? [] : Object.entries(textCellsToSheet(c.cells)).map(([name, value]) => ({ row: row - 1, col: column(header, name), value }));
    });
    if (writes.some((w) => w.col < 0)) return unavailable;
    for (const w of writes) values[w.row][w.col] = w.value;
    for (const c of changes) if (rowOfId(values, c.key, "clave") === null) values.push(orderRow(header, { ...textCellsToSheet(c.cells), clave: c.key }));
    return ok(null);
  },
};

export const configRepo: ConfigRepo = {
  async readConfig() {
    return ok(parseConfig(memory.Config).rows);
  },
};

export const schedulesRepo: SchedulesRepo = {
  async readSchedules() {
    return ok(parseSchedules(memory.Horarios).rows);
  },
};

const publicProblems = () =>
  [parseSections(memory.Secciones), parseMenu(memory.Carta), parseSchedules(memory.Horarios), parseConfig(memory.Config), parseTables(memory.Mesas)].flatMap(
    (l) => l.problems,
  );

// ── Horarios, Mesas and Config from the panel's Ajustes (AD-21, part 3b) ─────────────────────────────────

type SettingsSheet = "Horarios" | "Mesas" | "Config";

/** Rows (1 = header) with that identity: every row with that day + time (typed twice, both count); the `id` or `clave` row. */
function rowsOfKey(sheet: SettingsSheet, key: string): number[] {
  const values = memory[sheet];
  if (sheet !== "Horarios") {
    const row = rowOfId(values, key, sheet === "Mesas" ? "id" : "clave");
    return row === null ? [] : [row];
  }
  const day = column(values[0], "dia_semana");
  const time = column(values[0], "hora");
  const rows: number[] = [];
  for (let i = 1; i < values.length; i++) if (scheduleKey(values[i][day], values[i][time]) === key) rows.push(i + 1);
  return rows;
}

const scheduleKeyText = (k: ScheduleKey) => `${k.weekday}|${k.time}`;

/** All or nothing, like a single Sheets write. */
function updateLocalRows(sheet: SettingsSheet, changes: { key: string; cells: SettingsCells }[]) {
  const values = memory[sheet];
  const rows = changes.map((c) => rowsOfKey(sheet, c.key));
  if (rows.some((r) => !r.length)) return fail("not_found" as const);
  const writes = changes.flatMap((c, i) =>
    rows[i].flatMap((row) => Object.entries(settingsCellsToSheet(c.cells)).map(([name, value]) => ({ row: row - 1, col: column(values[0], name), value }))),
  );
  if (writes.some((w) => w.col < 0)) return unavailable;
  for (const w of writes) values[w.row][w.col] = w.value;
  return ok(null);
}

function addLocalRow(sheet: "Horarios" | "Mesas", cells: SettingsCells) {
  const values = memory[sheet];
  if (Object.keys(cells).some((c) => column(values[0], c) < 0)) return unavailable;
  values.push(orderRow(values[0], settingsCellsToSheet(cells)));
  return ok(null);
}

export const settingsWriter: SettingsWriter = {
  async readForWrite() {
    const idCol = column(memory.Mesas[0], "id");
    const dayCol = column(memory.Horarios[0], "dia_semana");
    const timeCol = column(memory.Horarios[0], "hora");
    return ok({
      schedules: parseSchedules(memory.Horarios).rows,
      tables: parseTables(memory.Mesas).rows,
      tableIds: memory.Mesas.slice(1).map((r) => String(r[idCol] ?? "").trim()).filter(Boolean),
      scheduleKeys: memory.Horarios.slice(1).flatMap((r) => scheduleKey(r[dayCol], r[timeCol]) ?? []),
      config: parseConfig(memory.Config).rows,
    });
  },

  async updateSchedules(changes) {
    return updateLocalRows("Horarios", changes.map((c) => ({ key: scheduleKeyText(c.key), cells: c.cells })));
  },

  async addSchedule(cells) {
    return addLocalRow("Horarios", cells);
  },

  async deleteSchedule(key) {
    const rows = rowsOfKey("Horarios", scheduleKeyText(key));
    if (!rows.length) return fail("not_found" as const);
    // Every row with that day + time, from the bottom up.
    for (const row of [...rows].sort((a, b) => b - a)) memory.Horarios.splice(row - 1, 1);
    return ok(null);
  },

  async updateTables(changes) {
    return updateLocalRows("Mesas", changes.map((c) => ({ key: c.id, cells: c.cells })));
  },

  async addTable(cells) {
    return addLocalRow("Mesas", cells);
  },

  async upsertConfig(changes) {
    const values = memory.Config;
    const keyCol = column(values[0], "clave");
    const valueCol = column(values[0], "valor");
    if (keyCol < 0 || valueCol < 0) return unavailable;
    for (const c of changes) {
      const value = settingsCellsToSheet({ valor: c.value }, c.key === "whatsapp").valor;
      const [row] = rowsOfKey("Config", c.key);
      if (row === undefined) values.push(orderRow(values[0], { clave: c.key, valor: value }));
      else values[row - 1][valueCol] = value;
    }
    return ok(null);
  },
};

export const bookingsRepo: BookingsRepo = {
  async readSnapshot() {
    const bookings = parseBookings(memory.Reservas);
    const closures = parseClosures(memory.Bloqueos);
    return ok({
      tables: parseTables(memory.Mesas).rows,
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
      schedules: parseSchedules(memory.Horarios).rows,
      tables: parseTables(memory.Mesas).rows,
      config: parseConfig(memory.Config).rows,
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
    // All or nothing, like Sheets' batchUpdate.
    const statusCol = column(header, "estado");
    for (const f of rows) memory.Bloqueos[(f as number) - 1][statusCol] = "anulado";
    for (const b of add) memory.Bloqueos.push(orderRow(header, closureToCells(b)));
    return ok(null);
  },
};
