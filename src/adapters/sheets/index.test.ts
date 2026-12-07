// Adaptador de Sheets con el cliente simulado.
// Sin datos (build sin planilla ni caché): los puertos responden servicio_no_disponible.
// Escrituras (AD-13, AD-14): la fila se ubica por id y la columna por encabezado; sin las columnas nuevas no se agrega nada.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Booking } from "@/features/bookings/types";

const client = vi.hoisted(() => ({ batchGet: vi.fn(), addRow: vi.fn(), writeCells: vi.fn(), rereadCells: vi.fn(), addAndChange: vi.fn(), sheetIds: vi.fn() }));
vi.mock("./client", async (original) => ({ ...(await original<typeof import("./client")>()), ...client }));
vi.mock("./cached-reads", () => ({ readPublicSheets: async () => null, readBookingSheets: async () => null, WRITE_SHEETS: [] }));

const { menuRepo, configRepo, schedulesRepo, bookingsRepo } = await import("./index");
const { SHEETS } = await import("./parsers");

describe("adaptador de Sheets sin datos", () => {
  it.each([
    ["carta", () => menuRepo.readMenu()],
    ["config", () => configRepo.readConfig()],
    ["horarios", () => schedulesRepo.readSchedules()],
    ["reservas (para mostrar)", () => bookingsRepo.readSnapshot()],
  ])("%s → servicio_no_disponible", async (_, read) => {
    expect(await read()).toEqual({ ok: false, error: "servicio_no_disponible" });
  });
});

const booking: Booking = {
  id: "01JDQ8Z6V3X9K2M4N5P6Q7R8S9",
  date: "2026-11-27",
  time: "20:00",
  partySize: 2,
  name: "Lucía",
  phone: "+5492962123456",
  email: "lucia@example.com",
  locale: "es",
  tableId: "1",
  shared: false,
  forced: false,
  status: "confirmada",
  source: "web",
  createdAt: "2026-11-25T12:00:00.000Z",
  updatedAt: "2026-11-25T12:00:00.000Z",
};

beforeEach(() => {
  for (const f of Object.values(client)) f.mockReset();
});

describe("escrituras en Reservas", () => {
  /** La lectura bajo el candado (readForWrite) que deja ubicadas las filas. */
  async function readUnderLock(bookings: unknown[][], closures: unknown[][] = [[...SHEETS.Bloqueos]]) {
    client.batchGet.mockResolvedValue({ Reservas: bookings, Bloqueos: closures, Horarios: [[...SHEETS.Horarios]], Mesas: [[...SHEETS.Mesas]], Config: [[...SHEETS.Config]] });
    client.sheetIds.mockResolvedValue({ Bloqueos: 7 });
    expect((await bookingsRepo.readForWrite()).ok).toBe(true);
    client.batchGet.mockClear();
  }

  it("actualizarReserva: ubica la fila con la lectura del candado, relee solo la celda id y escribe solo las celdas que cambian", async () => {
    // Encabezado en otro orden y la reserva en la fila 3 de la planilla.
    const header = ["estado", "id", "nombre", "actualizado_en", "aviso_error", "telefono", "llego_en"];
    await readUnderLock([header, ["confirmada", "OTRA", "X", "", "", "", ""], ["confirmada", booking.id, "Lucía", "", "", "+5492962123456", "2026-11-27T21:00:00Z"]]);
    client.rereadCells.mockResolvedValue([booking.id]);
    client.writeCells.mockResolvedValue(undefined);
    const changes = { status: "cancelada" as const, updatedAt: "2026-11-26T10:00:00.000Z", phone: "+5492962000000", name: "=Lucía", arrivedAt: "" };
    expect(await bookingsRepo.updateBooking(booking.id, changes)).toEqual({ ok: true, data: null });
    // Sin releer la hoja entera (fuera del presupuesto): solo la celda id de la fila 3.
    expect(client.batchGet).not.toHaveBeenCalled();
    expect(client.rereadCells).toHaveBeenCalledWith("Reservas", ["B3"]);
    expect(client.writeCells).toHaveBeenCalledWith("Reservas", [
      { a1: "A3", value: "cancelada" },
      { a1: "D3", value: "2026-11-26T10:00:00.000Z" },
      // El teléfono es estructurado (E.164): sin comilla. El nombre es texto libre: con comilla (AD-13).
      { a1: "F3", value: "+5492962000000" },
      { a1: "C3", value: "'=Lucía" },
      { a1: "G3", value: "" },
    ]);
  });

  it("actualizarReserva: si la celda id ya no es esa reserva (alguien ordenó la hoja), no escribe", async () => {
    await readUnderLock([["id", "estado"], [booking.id, "confirmada"]]);
    client.rereadCells.mockResolvedValue(["OTRA"]);
    expect(await bookingsRepo.updateBooking(booking.id, { status: "cancelada" })).toEqual({ ok: false, error: "servicio_no_disponible" });
    expect(client.writeCells).not.toHaveBeenCalled();
  });

  it("actualizarReserva con un id que no está: servicio_no_disponible, sin escribir", async () => {
    await readUnderLock([["id", "estado"], ["OTRA", "confirmada"]]);
    expect(await bookingsRepo.updateBooking(booking.id, { status: "cancelada" })).toEqual({ ok: false, error: "servicio_no_disponible" });
    expect(client.writeCells).not.toHaveBeenCalled();
  });

  it("escribirBloqueos: agrega los tramos y anula por id en un único batchUpdate, después de releer las celdas id", async () => {
    const header = [...SHEETS.Bloqueos];
    const row = (id: string) => header.map((c) => (c === "id" ? id : c === "desde" ? "2026-12-01" : c === "hasta" ? "2026-12-05" : c === "estado" ? "activo" : ""));
    await readUnderLock([[...SHEETS.Reservas]], [header, row("B0"), row("B1")]);
    client.rereadCells.mockResolvedValue(["B1"]);
    client.addAndChange.mockResolvedValue(undefined);
    const segment = { id: "B2", from: "2026-12-01", to: "2026-12-02", reason: "=x", status: "activo" as const };
    expect(await bookingsRepo.writeClosures({ add: [segment], revoke: ["B1"] })).toEqual({ ok: true, data: null });
    expect(client.rereadCells).toHaveBeenCalledWith("Bloqueos", ["A3"]);
    expect(client.addAndChange).toHaveBeenCalledTimes(1);
    const [sheet, rows, cells] = client.addAndChange.mock.calls[0];
    expect(sheet).toBe("Bloqueos");
    expect(rows[0][header.indexOf("motivo")]).toBe("'=x");
    expect(cells).toEqual([{ row: 2, column: header.indexOf("estado"), value: "anulado" }]);
  });

  it("leerParaEscribir devuelve las filas con problemas de todas las hojas", async () => {
    client.batchGet.mockResolvedValue({ Reservas: [[...SHEETS.Reservas], ["X1", "", "20:00"]], Bloqueos: [[...SHEETS.Bloqueos]], Horarios: [[...SHEETS.Horarios]], Mesas: [[...SHEETS.Mesas]], Config: [[...SHEETS.Config]] });
    client.sheetIds.mockResolvedValue({});
    const r = await bookingsRepo.readForWrite();
    expect(r.ok && r.data.problems.map((p) => [p.sheet, p.row])).toEqual([["Reservas", 2]]);
  });

  it("agregarReserva sin mesa_id en el encabezado (planilla sin migrar): servicio_no_disponible, sin agregar fila", async () => {
    await readUnderLock([SHEETS.Reservas.filter((c) => c !== "mesa_id")]);
    expect(await bookingsRepo.addBooking(booking)).toEqual({ ok: false, error: "servicio_no_disponible" });
    expect(client.addRow).not.toHaveBeenCalled();
  });

  it("agregarReserva con la planilla migrada: la fila en el orden real de las columnas", async () => {
    const header = [...SHEETS.Reservas].reverse();
    await readUnderLock([header]);
    client.addRow.mockResolvedValue(undefined);
    expect(await bookingsRepo.addBooking(booking)).toEqual({ ok: true, data: null });
    const [sheet, row] = client.addRow.mock.calls[0];
    expect(sheet).toBe("Reservas");
    expect(row[header.indexOf("id")]).toBe(booking.id);
    expect(row[header.indexOf("mesa_id")]).toBe("1");
  });
});
