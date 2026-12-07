// Sheets adapter with the mocked client.
// No data (build with no spreadsheet or cache): the ports answer service_unavailable.
// Writes (AD-13, AD-14): the row is found by id and the column by header; without the new columns nothing is added.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Booking } from "@/features/bookings/types";

const client = vi.hoisted(() => ({ batchGet: vi.fn(), addRow: vi.fn(), writeCells: vi.fn(), rereadCells: vi.fn(), addAndChange: vi.fn(), sheetIds: vi.fn() }));
vi.mock("./client", async (original) => ({ ...(await original<typeof import("./client")>()), ...client }));
vi.mock("./cached-reads", () => ({ readPublicSheets: async () => null, readBookingSheets: async () => null, WRITE_SHEETS: [] }));

const { menuRepo, configRepo, schedulesRepo, bookingsRepo } = await import("./index");
const { SHEETS } = await import("./parsers");

describe("Sheets adapter without data", () => {
  it.each([
    ["menu", () => menuRepo.readMenu()],
    ["config", () => configRepo.readConfig()],
    ["schedules", () => schedulesRepo.readSchedules()],
    ["bookings (for display)", () => bookingsRepo.readSnapshot()],
  ])("%s → service_unavailable", async (_, read) => {
    expect(await read()).toEqual({ ok: false, error: "service_unavailable" });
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

describe("writes to Reservas", () => {
  /** The read under the lock (readForWrite) that locates the rows. */
  async function readUnderLock(bookings: unknown[][], closures: unknown[][] = [[...SHEETS.Bloqueos]]) {
    client.batchGet.mockResolvedValue({ Reservas: bookings, Bloqueos: closures, Horarios: [[...SHEETS.Horarios]], Mesas: [[...SHEETS.Mesas]], Config: [[...SHEETS.Config]] });
    client.sheetIds.mockResolvedValue({ Bloqueos: 7 });
    expect((await bookingsRepo.readForWrite()).ok).toBe(true);
    client.batchGet.mockClear();
  }

  it("updateBooking: finds the row with the lock read, re-reads only the id cell and writes only the cells that change", async () => {
    // Header in a different order and the booking on row 3 of the spreadsheet.
    const header = ["estado", "id", "nombre", "actualizado_en", "aviso_error", "telefono", "llego_en"];
    await readUnderLock([header, ["confirmada", "OTHER", "X", "", "", "", ""], ["confirmada", booking.id, "Lucía", "", "", "+5492962123456", "2026-11-27T21:00:00Z"]]);
    client.rereadCells.mockResolvedValue([booking.id]);
    client.writeCells.mockResolvedValue(undefined);
    const changes = { status: "cancelada" as const, updatedAt: "2026-11-26T10:00:00.000Z", phone: "+5492962000000", name: "=Lucía", arrivedAt: "" };
    expect(await bookingsRepo.updateBooking(booking.id, changes)).toEqual({ ok: true, data: null });
    // Without re-reading the whole sheet (over budget): only the id cell of row 3.
    expect(client.batchGet).not.toHaveBeenCalled();
    expect(client.rereadCells).toHaveBeenCalledWith("Reservas", ["B3"]);
    expect(client.writeCells).toHaveBeenCalledWith("Reservas", [
      { a1: "A3", value: "cancelada" },
      { a1: "D3", value: "2026-11-26T10:00:00.000Z" },
      // The phone is structured (E.164): no quote. The name is free text: quoted (AD-13).
      { a1: "F3", value: "+5492962000000" },
      { a1: "C3", value: "'=Lucía" },
      { a1: "G3", value: "" },
    ]);
  });

  it("updateBooking: if the id cell is no longer that booking (someone sorted the sheet), it doesn't write", async () => {
    await readUnderLock([["id", "estado"], [booking.id, "confirmada"]]);
    client.rereadCells.mockResolvedValue(["OTHER"]);
    expect(await bookingsRepo.updateBooking(booking.id, { status: "cancelada" })).toEqual({ ok: false, error: "service_unavailable" });
    expect(client.writeCells).not.toHaveBeenCalled();
  });

  it("updateBooking with an id that isn't there: service_unavailable, no write", async () => {
    await readUnderLock([["id", "estado"], ["OTHER", "confirmada"]]);
    expect(await bookingsRepo.updateBooking(booking.id, { status: "cancelada" })).toEqual({ ok: false, error: "service_unavailable" });
    expect(client.writeCells).not.toHaveBeenCalled();
  });

  it("writeClosures: adds the ranges and revokes by id in a single batchUpdate, after re-reading the id cells", async () => {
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

  it("readForWrite returns the problem rows of every tab", async () => {
    client.batchGet.mockResolvedValue({ Reservas: [[...SHEETS.Reservas], ["X1", "", "20:00"]], Bloqueos: [[...SHEETS.Bloqueos]], Horarios: [[...SHEETS.Horarios]], Mesas: [[...SHEETS.Mesas]], Config: [[...SHEETS.Config]] });
    client.sheetIds.mockResolvedValue({});
    const r = await bookingsRepo.readForWrite();
    expect(r.ok && r.data.problems.map((p) => [p.sheet, p.row])).toEqual([["Reservas", 2]]);
  });

  it("addBooking without mesa_id in the header (unmigrated spreadsheet): service_unavailable, no row added", async () => {
    await readUnderLock([SHEETS.Reservas.filter((c) => c !== "mesa_id")]);
    expect(await bookingsRepo.addBooking(booking)).toEqual({ ok: false, error: "service_unavailable" });
    expect(client.addRow).not.toHaveBeenCalled();
  });

  it("addBooking with the migrated spreadsheet: the row in the real column order", async () => {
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
