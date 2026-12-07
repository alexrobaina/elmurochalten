import { describe, expect, it } from "vitest";
import { SHEETS, safeCell, rowsToObjects, parseClosures, parseMenu, parseConfig, parseSchedules, parseTables, parseBookings, parseSections, bookingToCells } from "./parsers";
import { missingColumns, rowOfId, orderRow } from "./rows";
import spreadsheet from "@/adapters/local/spreadsheet.json";

const ENC = ["id", "seccion_id", "orden", "nombre_es", "nombre_en", "nombre_fr", "descripcion_es", "descripcion_en", "descripcion_fr", "precio", "foto", "veggie", "visible"];

describe("parser de Carta", () => {
  it("lee una fila válida por encabezado, no por posición", () => {
    const enc = [...ENC].reverse();
    const row = ["goulash", "montana", 1, "Goulash", "", "", "", "", "", 40000, "goulash", false, true].reverse();
    const { rows, problems } = parseMenu([enc, row]);
    expect(problems).toEqual([]);
    expect(rows[0]).toMatchObject({ id: "goulash", sectionId: "montana", price: 40000, name: { es: "Goulash", en: undefined }, visible: true });
  });

  it('saltea la fila con precio "$ 40.000" y muestra el resto', () => {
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

  it("acepta precio como texto de dígitos y casillas como texto TRUE/FALSE", () => {
    const { rows } = parseMenu([ENC, ["a", "s", 1, "Uno", "", "", "", "", "", "15000", "", "TRUE", "FALSE"]]);
    expect(rows[0]).toMatchObject({ price: 15000, veggie: true, visible: false });
  });

  it("casillas vacías: visible por defecto, veggie no", () => {
    const { rows } = parseMenu([ENC, ["a", "s", 1, "Uno", "", "", "", "", "", 1, "", "", ""]]);
    expect(rows[0]).toMatchObject({ veggie: false, visible: true });
  });

  it("descarta ids repetidos y filas vacías", () => {
    const row = ["a", "s", 1, "Uno", "", "", "", "", "", 1, "", false, true];
    const { rows, problems } = parseMenu([ENC, row, ["", "", "", ""], row]);
    expect(rows).toHaveLength(1);
    expect(problems[0].error).toContain("repetido");
  });

  it("reporta la hoja entera si falta una columna obligatoria", () => {
    const { rows, problems } = parseMenu([["id", "nombre_es"], ["a", "Uno"]]);
    expect(rows).toEqual([]);
    expect(problems[0].error).toMatch(/faltan columnas: .*precio/);
  });
});

describe("parsers de Secciones, Horarios y Config", () => {
  it("Secciones", () => {
    const { rows } = parseSections([
      ["id", "orden", "nombre_es", "nombre_en", "nombre_fr", "visible"],
      ["postres", 6, "Postres", "Desserts", "", true],
      ["Mal Id", 1, "X", "", "", true],
    ]);
    expect(rows).toEqual([{ id: "postres", order: 6, name: { es: "Postres", en: "Desserts", fr: undefined }, visible: true }]);
  });

  it("Horarios: texto HH:mm, fracción de día y H:mm", () => {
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

  it("Config: valores como texto", () => {
    const { rows } = parseConfig([["clave", "valor"], ["max_personas_reserva", 8], ["whatsapp", ""]]);
    expect(rows).toEqual([
      { clave: "max_personas_reserva", valor: "8" },
      { clave: "whatsapp", valor: "" },
    ]);
  });

  it("ignora las filas de la plantilla que solo tienen casillas sin tildar", () => {
    const empty = Array.from({ length: 300 }, () => ["", "", "", "", "", "", "", "", "", "", "", false, false]);
    const { rows, problems } = parseMenu([ENC, ["a", "s", 1, "Uno", "", "", "", "", "", 1, "", false, true], ...empty]);
    expect(rows).toHaveLength(1);
    expect(problems).toEqual([]);
    expect(parseSchedules([["dia_semana", "hora", "activo"], [null, null, true]]).problems).toEqual([]);
  });

  it("filasAObjetos numera las filas como en la planilla", () => {
    expect(rowsToObjects([["A"], ["x"], [], ["y"]]).map((f) => f.row)).toEqual([2, 4]);
  });

  it("los datos locales pasan todos los parsers sin problemas", () => {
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

describe("parsers de Mesas, Reservas y Bloqueos", () => {
  const TABLES = [...SHEETS.Mesas];
  it("Mesas: ids escritos como número, casillas y reglas de min y max", () => {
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

  it("Reservas: ida y vuelta por celdas, en el orden real de las columnas", () => {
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

  it("Reservas sin las columnas nuevas: se leen igual y quedan en Filas con problemas hasta migrar", () => {
    const old = SHEETS.Reservas.filter((c) => !["mesa_id", "compartida", "forzada", "llego_en", "liberada_en"].includes(c));
    const row = old.map((c) => ({ id: "R1", fecha: "2026-11-27", hora: "20:00", personas: 2, nombre: "A", telefono: "+541", email: "a@b.c", idioma: "es", estado: "confirmada", origen: "web" })[c as "id"] ?? "");
    const { rows, problems } = parseBookings([old, row]);
    expect(rows).toHaveLength(1);
    expect(problems[0].error).toMatch(/faltan columnas nuevas: mesa_id.*--migrate/);
    expect(missingColumns("Reservas", old)).toEqual(["mesa_id", "compartida", "forzada", "llego_en", "liberada_en"]);
  });

  it("Bloqueos: días enteros u horas; estado por defecto activo", () => {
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

  it("celdaSegura: solo el texto que empieza con = + - @", () => {
    expect(safeCell("@x")).toBe("'@x");
    expect(safeCell("Lucía")).toBe("Lucía");
    expect(safeCell(3)).toBe(3);
    expect(safeCell(undefined)).toBe("");
  });
});
