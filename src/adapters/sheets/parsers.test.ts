import { describe, expect, it } from "vitest";
import { HOJAS, celdaSegura, filasAObjetos, parsearBloqueos, parsearCarta, parsearConfig, parsearHorarios, parsearMesas, parsearReservas, parsearSecciones, reservaACeldas } from "./parsers";
import { columnasFaltantes, filaDeId, ordenarFila } from "./rows";
import planilla from "@/adapters/local/spreadsheet.json";

const ENC = ["id", "seccion_id", "orden", "nombre_es", "nombre_en", "nombre_fr", "descripcion_es", "descripcion_en", "descripcion_fr", "precio", "foto", "veggie", "visible"];

describe("parser de Carta", () => {
  it("lee una fila válida por encabezado, no por posición", () => {
    const enc = [...ENC].reverse();
    const fila = ["goulash", "montana", 1, "Goulash", "", "", "", "", "", 40000, "goulash", false, true].reverse();
    const { filas, problemas } = parsearCarta([enc, fila]);
    expect(problemas).toEqual([]);
    expect(filas[0]).toMatchObject({ id: "goulash", seccionId: "montana", precio: 40000, nombre: { es: "Goulash", en: undefined }, visible: true });
  });

  it('saltea la fila con precio "$ 40.000" y muestra el resto', () => {
    const { filas, problemas } = parsearCarta([
      ENC,
      ["a", "s", 1, "Uno", "", "", "", "", "", "$ 40.000", "", false, true],
      ["b", "s", 2, "Dos", "", "", "", "", "", 15000, "", false, true],
    ]);
    expect(filas.map((f) => f.id)).toEqual(["b"]);
    expect(problemas).toHaveLength(1);
    expect(problemas[0]).toMatchObject({ hoja: "Carta", fila: 2 });
    expect(problemas[0].error).toContain("precio");
  });

  it("acepta precio como texto de dígitos y casillas como texto TRUE/FALSE", () => {
    const { filas } = parsearCarta([ENC, ["a", "s", 1, "Uno", "", "", "", "", "", "15000", "", "TRUE", "FALSE"]]);
    expect(filas[0]).toMatchObject({ precio: 15000, veggie: true, visible: false });
  });

  it("casillas vacías: visible por defecto, veggie no", () => {
    const { filas } = parsearCarta([ENC, ["a", "s", 1, "Uno", "", "", "", "", "", 1, "", "", ""]]);
    expect(filas[0]).toMatchObject({ veggie: false, visible: true });
  });

  it("descarta ids repetidos y filas vacías", () => {
    const fila = ["a", "s", 1, "Uno", "", "", "", "", "", 1, "", false, true];
    const { filas, problemas } = parsearCarta([ENC, fila, ["", "", "", ""], fila]);
    expect(filas).toHaveLength(1);
    expect(problemas[0].error).toContain("repetido");
  });

  it("reporta la hoja entera si falta una columna obligatoria", () => {
    const { filas, problemas } = parsearCarta([["id", "nombre_es"], ["a", "Uno"]]);
    expect(filas).toEqual([]);
    expect(problemas[0].error).toMatch(/faltan columnas: .*precio/);
  });
});

describe("parsers de Secciones, Horarios y Config", () => {
  it("Secciones", () => {
    const { filas } = parsearSecciones([
      ["id", "orden", "nombre_es", "nombre_en", "nombre_fr", "visible"],
      ["postres", 6, "Postres", "Desserts", "", true],
      ["Mal Id", 1, "X", "", "", true],
    ]);
    expect(filas).toEqual([{ id: "postres", orden: 6, nombre: { es: "Postres", en: "Desserts", fr: undefined }, visible: true }]);
  });

  it("Horarios: texto HH:mm, fracción de día y H:mm", () => {
    const { filas, problemas } = parsearHorarios([
      ["dia_semana", "hora", "activo"],
      [1, "19:30", true],
      [2, 0.8125, true],
      [3, "9:00", false],
      [4, "19:30:00", true],
      [8, "20:00", true],
      [1, "25:00", true],
    ]);
    expect(filas).toEqual([
      { diaSemana: 1, hora: "19:30", activo: true },
      { diaSemana: 2, hora: "19:30", activo: true },
      { diaSemana: 3, hora: "09:00", activo: false },
      { diaSemana: 4, hora: "19:30", activo: true },
    ]);
    expect(problemas).toHaveLength(2);
  });

  it("Config: valores como texto", () => {
    const { filas } = parsearConfig([["clave", "valor"], ["max_personas_reserva", 8], ["whatsapp", ""]]);
    expect(filas).toEqual([
      { clave: "max_personas_reserva", valor: "8" },
      { clave: "whatsapp", valor: "" },
    ]);
  });

  it("ignora las filas de la plantilla que solo tienen casillas sin tildar", () => {
    const vacias = Array.from({ length: 300 }, () => ["", "", "", "", "", "", "", "", "", "", "", false, false]);
    const { filas, problemas } = parsearCarta([ENC, ["a", "s", 1, "Uno", "", "", "", "", "", 1, "", false, true], ...vacias]);
    expect(filas).toHaveLength(1);
    expect(problemas).toEqual([]);
    expect(parsearHorarios([["dia_semana", "hora", "activo"], [null, null, true]]).problemas).toEqual([]);
  });

  it("filasAObjetos numera las filas como en la planilla", () => {
    expect(filasAObjetos([["A"], ["x"], [], ["y"]]).map((f) => f.fila)).toEqual([2, 4]);
  });

  it("los datos locales pasan todos los parsers sin problemas", () => {
    const h = planilla as unknown as Record<string, unknown[][]>;
    expect(parsearSecciones(h.Secciones as never).problemas).toEqual([]);
    expect(parsearCarta(h.Carta as never).problemas).toEqual([]);
    expect(parsearHorarios(h.Horarios as never).problemas).toEqual([]);
    expect(parsearConfig(h.Config as never).problemas).toEqual([]);
    expect(parsearMesas(h.Mesas as never).problemas).toEqual([]);
    expect(parsearReservas(h.Reservas as never).problemas).toEqual([]);
    expect(parsearBloqueos(h.Bloqueos as never).problemas).toEqual([]);
  });
});

describe("parsers de Mesas, Reservas y Bloqueos", () => {
  const MESAS = [...HOJAS.Mesas];
  it("Mesas: ids escritos como número, casillas y reglas de min y max", () => {
    const { filas, problemas } = parsearMesas([
      MESAS,
      [1, "", 1, 2, 2, false, true, true, ""],
      ["5", "Mesa 5", 5, 3, 4, false, true, true, ""],
      ["x", "", 9, 4, 2, false, true, true, ""],
      ["y", "", 9, 0, 2, false, true, true, ""],
      ["z", "", 9, 1, 8, true, true, true, ""],
    ]);
    expect(filas.map((m) => m.id)).toEqual(["1", "5"]);
    expect(filas[0]).toMatchObject({ nombre: "Mesa 1", minPersonas: 2, maxPersonas: 2, compartida: false, web: true, activo: true });
    expect(problemas.map((p) => p.fila)).toEqual([4, 5, 6]);
    expect(problemas[2].error).toContain("foto");
  });

  it("Reservas: ida y vuelta por celdas, en el orden real de las columnas", () => {
    const reserva = {
      id: "01JDQ8Z6V3X9K2M4N5P6Q7R8S9",
      fecha: "2026-11-27",
      hora: "20:00",
      personas: 2,
      nombre: "=HYPERLINK(1)",
      telefono: "+5492962123456",
      email: "a@b.com",
      idioma: "fr" as const,
      nota: "-sin TACC",
      mesaId: "1",
      compartida: false,
      forzada: false,
      estado: "confirmada" as const,
      origen: "web" as const,
      creadoEn: "2026-11-25T12:00:00.000Z",
      actualizadoEn: "2026-11-25T12:00:00.000Z",
    };
    const encabezado = [...HOJAS.Reservas].reverse();
    const fila = ordenarFila(encabezado, reservaACeldas(reserva));
    expect(fila[encabezado.indexOf("nombre")]).toBe("'=HYPERLINK(1)");
    expect(fila[encabezado.indexOf("telefono")]).toBe("+5492962123456");
    const { filas, problemas } = parsearReservas([encabezado, fila]);
    expect(problemas).toEqual([]);
    expect(filas[0]).toMatchObject({ ...reserva, nombre: "=HYPERLINK(1)", nota: "-sin TACC" });
    expect(filaDeId([encabezado, ["x"], fila], reserva.id)).toBe(3);
  });

  it("Reservas sin las columnas nuevas: se leen igual y quedan en Filas con problemas hasta migrar", () => {
    const viejas = HOJAS.Reservas.filter((c) => !["mesa_id", "compartida", "forzada", "llego_en", "liberada_en"].includes(c));
    const fila = viejas.map((c) => ({ id: "R1", fecha: "2026-11-27", hora: "20:00", personas: 2, nombre: "A", telefono: "+541", email: "a@b.c", idioma: "es", estado: "confirmada", origen: "web" })[c as "id"] ?? "");
    const { filas, problemas } = parsearReservas([viejas, fila]);
    expect(filas).toHaveLength(1);
    expect(problemas[0].error).toMatch(/faltan columnas nuevas: mesa_id.*--migrar/);
    expect(columnasFaltantes("Reservas", viejas)).toEqual(["mesa_id", "compartida", "forzada", "llego_en", "liberada_en"]);
  });

  it("Bloqueos: días enteros u horas; estado por defecto activo", () => {
    const { filas, problemas } = parsearBloqueos([
      [...HOJAS.Bloqueos],
      ["B1", "2026-12-01", "2026-12-01", "", "", "Feriado", "", "", ""],
      ["B2", "2026-12-02", "2026-12-02", 0.75, "19:00", "", "anulado", "", ""],
      ["B3", "2026-12-05", "2026-12-04", "", "", "", "activo", "", ""],
      ["B4", "2026-12-06", "2026-12-06", "20:00", "19:00", "", "activo", "", ""],
      ["B5", "2026-12-07", "2026-12-07", "19:00", "19:00", "", "activo", "", ""],
    ]);
    expect(filas).toEqual([
      expect.objectContaining({ id: "B1", estado: "activo", horaDesde: undefined }),
      expect.objectContaining({ id: "B2", estado: "anulado", horaDesde: "18:00", horaHasta: "19:00" }),
    ]);
    expect(problemas.map((p) => p.fila)).toEqual([4, 5, 6]);
    expect(problemas[1].error).toContain("hora_desde < hora_hasta");
  });

  it("celdaSegura: solo el texto que empieza con = + - @", () => {
    expect(celdaSegura("@x")).toBe("'@x");
    expect(celdaSegura("Lucía")).toBe("Lucía");
    expect(celdaSegura(3)).toBe(3);
    expect(celdaSegura(undefined)).toBe("");
  });
});
