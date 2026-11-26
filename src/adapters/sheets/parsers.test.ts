import { describe, expect, it } from "vitest";
import { filasAObjetos, parsearCarta, parsearConfig, parsearHorarios, parsearSecciones } from "./parsers";
import planilla from "@/adapters/local/planilla.json";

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
  });
});
