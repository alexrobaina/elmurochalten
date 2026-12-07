// Adaptador de Sheets con el cliente simulado.
// Sin datos (build sin planilla ni caché): los puertos responden servicio_no_disponible.
// Escrituras (AD-13, AD-14): la fila se ubica por id y la columna por encabezado; sin las columnas nuevas no se agrega nada.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Reserva } from "@/features/bookings/types";

const cliente = vi.hoisted(() => ({ batchGet: vi.fn(), agregarFila: vi.fn(), escribirCeldas: vi.fn(), releerCeldas: vi.fn(), agregarYCambiar: vi.fn(), sheetIds: vi.fn() }));
vi.mock("./client", async (original) => ({ ...(await original<typeof import("./client")>()), ...cliente }));
vi.mock("./cached-reads", () => ({ leerHojasPublicas: async () => null, leerHojasReservas: async () => null, HOJAS_ESCRITURA: [] }));

const { cartaRepo, configRepo, horariosRepo, reservasRepo } = await import("./index");
const { HOJAS } = await import("./parsers");

describe("adaptador de Sheets sin datos", () => {
  it.each([
    ["carta", () => cartaRepo.leerCarta()],
    ["config", () => configRepo.leerConfig()],
    ["horarios", () => horariosRepo.leerHorarios()],
    ["reservas (para mostrar)", () => reservasRepo.leerSnapshot()],
  ])("%s → servicio_no_disponible", async (_, leer) => {
    expect(await leer()).toEqual({ ok: false, error: "servicio_no_disponible" });
  });
});

const reserva: Reserva = {
  id: "01JDQ8Z6V3X9K2M4N5P6Q7R8S9",
  fecha: "2026-11-27",
  hora: "20:00",
  personas: 2,
  nombre: "Lucía",
  telefono: "+5492962123456",
  email: "lucia@example.com",
  idioma: "es",
  mesaId: "1",
  compartida: false,
  forzada: false,
  estado: "confirmada",
  origen: "web",
  creadoEn: "2026-11-25T12:00:00.000Z",
  actualizadoEn: "2026-11-25T12:00:00.000Z",
};

beforeEach(() => {
  for (const f of Object.values(cliente)) f.mockReset();
});

describe("escrituras en Reservas", () => {
  /** La lectura bajo el candado (leerParaEscribir) que deja ubicadas las filas. */
  async function leerBajoCandado(reservas: unknown[][], bloqueos: unknown[][] = [[...HOJAS.Bloqueos]]) {
    cliente.batchGet.mockResolvedValue({ Reservas: reservas, Bloqueos: bloqueos, Horarios: [[...HOJAS.Horarios]], Mesas: [[...HOJAS.Mesas]], Config: [[...HOJAS.Config]] });
    cliente.sheetIds.mockResolvedValue({ Bloqueos: 7 });
    expect((await reservasRepo.leerParaEscribir()).ok).toBe(true);
    cliente.batchGet.mockClear();
  }

  it("actualizarReserva: ubica la fila con la lectura del candado, relee solo la celda id y escribe solo las celdas que cambian", async () => {
    // Encabezado en otro orden y la reserva en la fila 3 de la planilla.
    const encabezado = ["estado", "id", "nombre", "actualizado_en", "aviso_error", "telefono", "llego_en"];
    await leerBajoCandado([encabezado, ["confirmada", "OTRA", "X", "", "", "", ""], ["confirmada", reserva.id, "Lucía", "", "", "+5492962123456", "2026-11-27T21:00:00Z"]]);
    cliente.releerCeldas.mockResolvedValue([reserva.id]);
    cliente.escribirCeldas.mockResolvedValue(undefined);
    const cambios = { estado: "cancelada" as const, actualizadoEn: "2026-11-26T10:00:00.000Z", telefono: "+5492962000000", nombre: "=Lucía", llegoEn: "" };
    expect(await reservasRepo.actualizarReserva(reserva.id, cambios)).toEqual({ ok: true, data: null });
    // Sin releer la hoja entera (fuera del presupuesto): solo la celda id de la fila 3.
    expect(cliente.batchGet).not.toHaveBeenCalled();
    expect(cliente.releerCeldas).toHaveBeenCalledWith("Reservas", ["B3"]);
    expect(cliente.escribirCeldas).toHaveBeenCalledWith("Reservas", [
      { a1: "A3", valor: "cancelada" },
      { a1: "D3", valor: "2026-11-26T10:00:00.000Z" },
      // El teléfono es estructurado (E.164): sin comilla. El nombre es texto libre: con comilla (AD-13).
      { a1: "F3", valor: "+5492962000000" },
      { a1: "C3", valor: "'=Lucía" },
      { a1: "G3", valor: "" },
    ]);
  });

  it("actualizarReserva: si la celda id ya no es esa reserva (alguien ordenó la hoja), no escribe", async () => {
    await leerBajoCandado([["id", "estado"], [reserva.id, "confirmada"]]);
    cliente.releerCeldas.mockResolvedValue(["OTRA"]);
    expect(await reservasRepo.actualizarReserva(reserva.id, { estado: "cancelada" })).toEqual({ ok: false, error: "servicio_no_disponible" });
    expect(cliente.escribirCeldas).not.toHaveBeenCalled();
  });

  it("actualizarReserva con un id que no está: servicio_no_disponible, sin escribir", async () => {
    await leerBajoCandado([["id", "estado"], ["OTRA", "confirmada"]]);
    expect(await reservasRepo.actualizarReserva(reserva.id, { estado: "cancelada" })).toEqual({ ok: false, error: "servicio_no_disponible" });
    expect(cliente.escribirCeldas).not.toHaveBeenCalled();
  });

  it("escribirBloqueos: agrega los tramos y anula por id en un único batchUpdate, después de releer las celdas id", async () => {
    const encabezado = [...HOJAS.Bloqueos];
    const fila = (id: string) => encabezado.map((c) => (c === "id" ? id : c === "desde" ? "2026-12-01" : c === "hasta" ? "2026-12-05" : c === "estado" ? "activo" : ""));
    await leerBajoCandado([[...HOJAS.Reservas]], [encabezado, fila("B0"), fila("B1")]);
    cliente.releerCeldas.mockResolvedValue(["B1"]);
    cliente.agregarYCambiar.mockResolvedValue(undefined);
    const tramo = { id: "B2", desde: "2026-12-01", hasta: "2026-12-02", motivo: "=x", estado: "activo" as const };
    expect(await reservasRepo.escribirBloqueos({ agregar: [tramo], anular: ["B1"] })).toEqual({ ok: true, data: null });
    expect(cliente.releerCeldas).toHaveBeenCalledWith("Bloqueos", ["A3"]);
    expect(cliente.agregarYCambiar).toHaveBeenCalledTimes(1);
    const [hoja, filas, celdas] = cliente.agregarYCambiar.mock.calls[0];
    expect(hoja).toBe("Bloqueos");
    expect(filas[0][encabezado.indexOf("motivo")]).toBe("'=x");
    expect(celdas).toEqual([{ fila: 2, columna: encabezado.indexOf("estado"), valor: "anulado" }]);
  });

  it("leerParaEscribir devuelve las filas con problemas de todas las hojas", async () => {
    cliente.batchGet.mockResolvedValue({ Reservas: [[...HOJAS.Reservas], ["X1", "", "20:00"]], Bloqueos: [[...HOJAS.Bloqueos]], Horarios: [[...HOJAS.Horarios]], Mesas: [[...HOJAS.Mesas]], Config: [[...HOJAS.Config]] });
    cliente.sheetIds.mockResolvedValue({});
    const r = await reservasRepo.leerParaEscribir();
    expect(r.ok && r.data.problemas.map((p) => [p.hoja, p.fila])).toEqual([["Reservas", 2]]);
  });

  it("agregarReserva sin mesa_id en el encabezado (planilla sin migrar): servicio_no_disponible, sin agregar fila", async () => {
    await leerBajoCandado([HOJAS.Reservas.filter((c) => c !== "mesa_id")]);
    expect(await reservasRepo.agregarReserva(reserva)).toEqual({ ok: false, error: "servicio_no_disponible" });
    expect(cliente.agregarFila).not.toHaveBeenCalled();
  });

  it("agregarReserva con la planilla migrada: la fila en el orden real de las columnas", async () => {
    const encabezado = [...HOJAS.Reservas].reverse();
    await leerBajoCandado([encabezado]);
    cliente.agregarFila.mockResolvedValue(undefined);
    expect(await reservasRepo.agregarReserva(reserva)).toEqual({ ok: true, data: null });
    const [hoja, fila] = cliente.agregarFila.mock.calls[0];
    expect(hoja).toBe("Reservas");
    expect(fila[encabezado.indexOf("id")]).toBe(reserva.id);
    expect(fila[encabezado.indexOf("mesa_id")]).toBe("1");
  });
});
