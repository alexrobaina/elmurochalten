import { describe, expect, it } from "vitest";
import { SHEETS, safeCell, scheduleKey, rowsToObjects, parseClosures, parseMenu, parseConfig, parseSchedules, parseTables, parseBookings, parseSections, bookingToCells } from "./parsers";
import { missingColumns, rowOfId, orderRow } from "./rows";
import spreadsheet from "@/adapters/local/spreadsheet.json";

/** A Carta header from before the five locales added on 09/12/2026 (AD-9). */
const OLD_ENC = ["id", "seccion_id", "orden", "nombre_es", "nombre_en", "nombre_fr", "descripcion_es", "descripcion_en", "descripcion_fr", "precio", "foto", "veggie", "visible"];
const ADDED = ["de", "pt", "zh", "ru", "he"].flatMap((l) => [`nombre_${l}`, `descripcion_${l}`]);
/** Migrated: the new columns at the end, as the migration appends them (columns are found by header, AD-14). */
const ENC = [...OLD_ENC, ...ADDED];

describe("Carta parser", () => {
  it("eight locales (AD-9): each `_<locale>` column by header; an empty translation is undefined (the site shows Spanish)", () => {
    const row = ["locro", "s", 1, "Locro", "Locro stew", "", "", "", "", 40000, "", false, true, "Locro-Eintopf", "", "", "", "洛克罗炖菜", "", "", "", "לוקרו", ""];
    const { rows, problems } = parseMenu([ENC, row]);
    expect(problems).toEqual([]);
    expect(rows[0].name).toEqual({ es: "Locro", en: "Locro stew", de: "Locro-Eintopf", zh: "洛克罗炖菜", he: "לוקרו" });
    expect(rows[0].name.ru).toBeUndefined();
  });

  it("a sheet not migrated yet (no _de… columns): read as before, flagged until `--migrate` (AD-2)", () => {
    const { rows, problems } = parseMenu([OLD_ENC, ["locro", "s", 1, "Locro", "Locro stew", "", "", "", "", 40000, "", false, true]]);
    expect(rows.map((r) => r.id)).toEqual(["locro"]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({ sheet: "Carta", row: 1 });
    expect(problems[0].error).toContain("faltan columnas nuevas: nombre_de");
    expect(problems[0].error).toContain("--migrate");
    expect(parseSections([["id", "orden", "nombre_es", "nombre_en", "nombre_fr", "visible"], ["s", 1, "Postres", "", "", true]]).rows[0].name.es).toBe("Postres");
  });

  it("reads a valid row by header, not by position", () => {
    const enc = [...OLD_ENC].reverse().concat(ADDED);
    const row = ["goulash", "montana", 1, "Goulash", "", "", "", "", "", 40000, "goulash", false, true].reverse();
    const { rows, problems } = parseMenu([enc, row]);
    expect(problems).toEqual([]);
    expect(rows[0]).toMatchObject({ id: "goulash", sectionId: "montana", price: 40000, name: { es: "Goulash", en: undefined }, visible: true });
  });

  it("undoes the ' that safeCell adds to free text (names and descriptions, both tabs)", () => {
    const { rows } = parseMenu([ENC, ["a", "s", 1, "'=Flan", "'+Flan", "", "'-picante", "'@x", "", 9000, "", false, true]]);
    expect(rows[0]).toMatchObject({ name: { es: "=Flan", en: "+Flan" }, description: { es: "-picante", en: "@x" } });
    // A quote that safeCell wouldn't have added stays.
    expect(parseMenu([ENC, ["a", "s", 1, "'Flan'", "", "", "", "", "", 9000, "", false, true]]).rows[0].name.es).toBe("'Flan'");
    expect(parseSections([[...SHEETS.Secciones], ["s", 1, "'-Postres", "", "", true]]).rows[0].name.es).toBe("-Postres");
  });

  it('skips the row with price "$ 40.000" and shows the rest', () => {
    const { rows, problems } = parseMenu([
      ENC,
      ["a", "s", 1, "Uno", "", "", "", "", "", "$ 40.000", "", false, true],
      ["b", "s", 2, "Dos", "", "", "", "", "", 15000, "", false, true],
    ]);
    expect(rows.map((f) => f.id)).toEqual(["b"]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({ sheet: "Carta", row: 2 });
    expect(problems[0].error).toContain("precio");
  });

  it("accepts price as digit text and checkboxes as TRUE/FALSE text", () => {
    const { rows } = parseMenu([ENC, ["a", "s", 1, "Uno", "", "", "", "", "", "15000", "", "TRUE", "FALSE"]]);
    expect(rows[0]).toMatchObject({ price: 15000, veggie: true, visible: false });
  });

  it("empty checkboxes: visible by default, veggie not", () => {
    const { rows } = parseMenu([ENC, ["a", "s", 1, "Uno", "", "", "", "", "", 1, "", "", ""]]);
    expect(rows[0]).toMatchObject({ veggie: false, visible: true });
  });

  it("discards repeated ids and empty rows", () => {
    const row = ["a", "s", 1, "Uno", "", "", "", "", "", 1, "", false, true];
    const { rows, problems } = parseMenu([ENC, row, ["", "", "", ""], row]);
    expect(rows).toHaveLength(1);
    expect(problems[0].error).toContain("repetido");
  });

  it("reports the whole sheet if a required column is missing", () => {
    const { rows, problems } = parseMenu([["id", "nombre_es"], ["a", "Uno"]]);
    expect(rows).toEqual([]);
    expect(problems[0].error).toMatch(/faltan columnas: .*precio/);
  });
});

describe("Secciones, Horarios and Config parsers", () => {
  it("Secciones", () => {
    const { rows } = parseSections([
      ["id", "orden", "nombre_es", "nombre_en", "nombre_fr", "visible"],
      ["postres", 6, "Postres", "Desserts", "", true],
      ["Mal Id", 1, "X", "", "", true],
    ]);
    expect(rows).toEqual([{ id: "postres", order: 6, name: { es: "Postres", en: "Desserts", fr: undefined }, visible: true }]);
  });

  it("Horarios: HH:mm text, day fraction and H:mm", () => {
    const { rows, problems } = parseSchedules([
      ["dia_semana", "hora", "activo"],
      [1, "19:30", true],
      [2, 0.8125, true],
      [3, "9:00", false],
      [4, "19:30:00", true],
      [8, "20:00", true],
      [1, "25:00", true],
    ]);
    expect(rows).toEqual([
      { weekday: 1, time: "19:30", active: true },
      { weekday: 2, time: "19:30", active: true },
      { weekday: 3, time: "09:00", active: false },
      { weekday: 4, time: "19:30", active: true },
    ]);
    expect(problems).toHaveLength(2);
  });

  it("Config: values as text", () => {
    const { rows } = parseConfig([["clave", "valor"], ["max_personas_reserva", 8], ["whatsapp", ""]]);
    expect(rows).toEqual([
      { clave: "max_personas_reserva", valor: "8" },
      { clave: "whatsapp", valor: "" },
    ]);
  });

  it("ignores template rows that only have unchecked checkboxes", () => {
    const empty = Array.from({ length: 300 }, () => ["", "", "", "", "", "", "", "", "", "", "", false, false]);
    const { rows, problems } = parseMenu([ENC, ["a", "s", 1, "Uno", "", "", "", "", "", 1, "", false, true], ...empty]);
    expect(rows).toHaveLength(1);
    expect(problems).toEqual([]);
    expect(parseSchedules([["dia_semana", "hora", "activo"], [null, null, true]]).problems).toEqual([]);
  });

  it("rowsToObjects numbers rows as in the spreadsheet", () => {
    expect(rowsToObjects([["A"], ["x"], [], ["y"]]).map((f) => f.row)).toEqual([2, 4]);
  });

  it("local data passes every parser without problems", () => {
    const h = spreadsheet as unknown as Record<string, unknown[][]>;
    expect(parseSections(h.Secciones as never).problems).toEqual([]);
    expect(parseMenu(h.Carta as never).problems).toEqual([]);
    expect(parseSchedules(h.Horarios as never).problems).toEqual([]);
    expect(parseConfig(h.Config as never).problems).toEqual([]);
    expect(parseTables(h.Mesas as never).problems).toEqual([]);
    expect(parseBookings(h.Reservas as never).problems).toEqual([]);
    expect(parseClosures(h.Bloqueos as never).problems).toEqual([]);
  });
});

describe("Mesas, Reservas and Bloqueos parsers", () => {
  const TABLES = [...SHEETS.Mesas];
  it("Mesas: ids typed as numbers, checkboxes and min/max rules", () => {
    const { rows, problems } = parseTables([
      TABLES,
      [1, "", 1, 2, 2, false, true, true, ""],
      ["5", "Mesa 5", 5, 3, 4, false, true, true, ""],
      ["x", "", 9, 4, 2, false, true, true, ""],
      ["y", "", 9, 0, 2, false, true, true, ""],
      ["z", "", 9, 1, 8, true, true, true, ""],
    ]);
    expect(rows.map((m) => m.id)).toEqual(["1", "5"]);
    expect(rows[0]).toMatchObject({ name: "Mesa 1", minPartySize: 2, maxPartySize: 2, shared: false, web: true, active: true });
    expect(problems.map((p) => p.row)).toEqual([4, 5, 6]);
    expect(problems[2].error).toContain("foto");
  });

  it("Mesas and Config: free text written by the panel reads back without the safeCell quote", () => {
    expect(parseTables([TABLES, ["1", "'=Ventana", 1, 2, 2, false, true, true, ""]]).rows[0].name).toBe("=Ventana");
    expect(parseConfig([["clave", "valor"], ["horario_atencion_es", "'-Todos los días"]]).rows[0].valor).toBe("-Todos los días");
  });

  it("scheduleKey: a Horarios row's identity however its cells look", () => {
    for (const [day, time] of [[6, "20:00"], ["6", "20:00:00"], [6, 20 / 24], ["6", "0.8333333333333334"]] as const) expect(scheduleKey(day, time)).toBe("6|20:00");
    expect(scheduleKey(6, "9:30")).toBe("6|09:30");
    expect(scheduleKey(8, "20:00")).toBeNull();
    expect(scheduleKey("", "")).toBeNull();
  });

  it("Reservas: round trip through cells, in the real column order", () => {
    const booking = {
      id: "01JDQ8Z6V3X9K2M4N5P6Q7R8S9",
      date: "2026-11-27",
      time: "20:00",
      partySize: 2,
      name: "=HYPERLINK(1)",
      phone: "+5492962123456",
      email: "a@b.com",
      locale: "fr" as const,
      note: "-sin TACC",
      tableId: "1",
      shared: false,
      forced: false,
      status: "confirmada" as const,
      source: "web" as const,
      createdAt: "2026-11-25T12:00:00.000Z",
      updatedAt: "2026-11-25T12:00:00.000Z",
    };
    const header = [...SHEETS.Reservas].reverse();
    const row = orderRow(header, bookingToCells(booking));
    expect(row[header.indexOf("nombre")]).toBe("'=HYPERLINK(1)");
    expect(row[header.indexOf("telefono")]).toBe("+5492962123456");
    const { rows, problems } = parseBookings([header, row]);
    expect(problems).toEqual([]);
    expect(rows[0]).toMatchObject({ ...booking, name: "=HYPERLINK(1)", note: "-sin TACC" });
    expect(rowOfId([header, ["x"], row], booking.id)).toBe(3);
  });

  it("Reservas without the new columns: still read and listed in Filas con problemas until migrated", () => {
    const old = SHEETS.Reservas.filter((c) => !["mesa_id", "compartida", "forzada", "llego_en", "liberada_en"].includes(c));
    const row = old.map((c) => ({ id: "R1", fecha: "2026-11-27", hora: "20:00", personas: 2, nombre: "A", telefono: "+541", email: "a@b.c", idioma: "es", estado: "confirmada", origen: "web" })[c as "id"] ?? "");
    const { rows, problems } = parseBookings([old, row]);
    expect(rows).toHaveLength(1);
    expect(problems[0].error).toMatch(/faltan columnas nuevas: mesa_id.*--migrate/);
    expect(missingColumns("Reservas", old)).toEqual(["mesa_id", "compartida", "forzada", "llego_en", "liberada_en"]);
  });

  it("Bloqueos: whole days or hours; default status activo", () => {
    const { rows, problems } = parseClosures([
      [...SHEETS.Bloqueos],
      ["B1", "2026-12-01", "2026-12-01", "", "", "Feriado", "", "", ""],
      ["B2", "2026-12-02", "2026-12-02", 0.75, "19:00", "", "anulado", "", ""],
      ["B3", "2026-12-05", "2026-12-04", "", "", "", "activo", "", ""],
      ["B4", "2026-12-06", "2026-12-06", "20:00", "19:00", "", "activo", "", ""],
      ["B5", "2026-12-07", "2026-12-07", "19:00", "19:00", "", "activo", "", ""],
    ]);
    expect(rows).toEqual([
      expect.objectContaining({ id: "B1", status: "activo", fromTime: undefined }),
      expect.objectContaining({ id: "B2", status: "anulado", fromTime: "18:00", toTime: "19:00" }),
    ]);
    expect(problems.map((p) => p.row)).toEqual([4, 5, 6]);
    expect(problems[1].error).toContain("hora_desde < hora_hasta");
  });

  it("safeCell: only text starting with = + - @", () => {
    expect(safeCell("@x")).toBe("'@x");
    expect(safeCell("Lucía")).toBe("Lucía");
    expect(safeCell(3)).toBe(3);
    expect(safeCell(undefined)).toBe("");
  });
});
