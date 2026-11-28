// Adaptador de Sheets con el cliente simulado.
// Sin datos (build sin planilla ni caché): los puertos responden servicio_no_disponible.
// Escrituras (AD-13, AD-14): la fila se ubica por id y la columna por encabezado; sin las columnas nuevas no se agrega nada.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Reserva } from "@/features/reservas/tipos";

const cliente = vi.hoisted(() => ({ batchGet: vi.fn(), agregarFila: vi.fn(), escribirCeldas: vi.fn() }));
vi.mock("./cliente", async (original) => ({ ...(await original<typeof import("./cliente")>()), ...cliente }));
vi.mock("./lectura", () => ({ leerHojasPublicas: async () => null, leerHojasReservas: async () => null, HOJAS_ESCRITURA: [] }));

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
  it("actualizarReserva escribe solo las celdas que cambian, ubicadas por id y por encabezado", async () => {
    // Encabezado en otro orden y la reserva en la fila 3 de la planilla.
    const encabezado = ["estado", "id", "nombre", "actualizado_en", "aviso_error"];
    cliente.batchGet.mockResolvedValue({ Reservas: [encabezado, ["confirmada", "OTRA", "X", "", ""], ["confirmada", reserva.id, "Lucía", "", ""]] });
    cliente.escribirCeldas.mockResolvedValue(undefined);
    expect(await reservasRepo.actualizarReserva(reserva.id, { estado: "cancelada", actualizadoEn: "2026-11-26T10:00:00.000Z" })).toEqual({ ok: true, data: null });
    expect(cliente.batchGet).toHaveBeenCalledWith(["Reservas"]);
    expect(cliente.escribirCeldas).toHaveBeenCalledWith("Reservas", [
      { a1: "A3", valor: "cancelada" },
      { a1: "D3", valor: "2026-11-26T10:00:00.000Z" },
    ]);
  });

  it("actualizarReserva con un id que no está: servicio_no_disponible, sin escribir", async () => {
    cliente.batchGet.mockResolvedValue({ Reservas: [["id", "estado"], ["OTRA", "confirmada"]] });
    expect(await reservasRepo.actualizarReserva(reserva.id, { estado: "cancelada" })).toEqual({ ok: false, error: "servicio_no_disponible" });
    expect(cliente.escribirCeldas).not.toHaveBeenCalled();
  });

  it("agregarReserva sin mesa_id en el encabezado (planilla sin migrar): servicio_no_disponible, sin agregar fila", async () => {
    cliente.batchGet.mockResolvedValue({ Reservas: [HOJAS.Reservas.filter((c) => c !== "mesa_id")] });
    expect(await reservasRepo.agregarReserva(reserva)).toEqual({ ok: false, error: "servicio_no_disponible" });
    expect(cliente.agregarFila).not.toHaveBeenCalled();
  });

  it("agregarReserva con la planilla migrada: la fila en el orden real de las columnas", async () => {
    const encabezado = [...HOJAS.Reservas].reverse();
    cliente.batchGet.mockResolvedValue({ Reservas: [encabezado] });
    cliente.agregarFila.mockResolvedValue(undefined);
    expect(await reservasRepo.agregarReserva(reserva)).toEqual({ ok: true, data: null });
    const [hoja, fila] = cliente.agregarFila.mock.calls[0];
    expect(hoja).toBe("Reservas");
    expect(fila[encabezado.indexOf("id")]).toBe(reserva.id);
    expect(fila[encabezado.indexOf("mesa_id")]).toBe("1");
  });
});
