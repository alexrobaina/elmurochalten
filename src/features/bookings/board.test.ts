// Lo que muestra el panel (funciones puras): tablero y lista de Hoy, Semana y Avisos.
import { describe, expect, it } from "vitest";
import { buildNotices, buildDay, buildWeek, conflictOf, hasNotices, accessibleName, type BoardCell } from "./board";
import { closure, SHARED, CONFIG, SCHEDULES, TABLES, booking } from "./fixtures.test-utils";
import type { Snapshot } from "./types";

const TODAY = "2026-11-27";
// 18:16 en El Chaltén.
const NOW = new Date("2026-11-27T21:16:00Z");

const day = (snapshot: Snapshot, now = NOW) => buildDay({ date: TODAY, schedules: SCHEDULES, snapshot, config: CONFIG, now });
const cells = (d: ReturnType<typeof day>, table: string) => d.rows.find((f) => f.table.id === table)!.cells;
const shape = (c: BoardCell[]) => c.map((x) => (x.type === "libre" ? `libre:${x.span}:${x.text}` : `${x.type}:${x.span}:${x.items.map((i) => i.booking.name).join("+")}`));

describe("tablero de Hoy", () => {
  it("una reserva es un td con colspan desde su hora hasta el final; antes, 'libre hasta las HH'", () => {
    const d = day({ tables: TABLES, closures: [], bookings: [booking({ date: TODAY, time: "19:00", tableId: "5", name: "Müller", partySize: 4 })] });
    expect(d.times).toEqual(["18:00", "19:00", "20:00"]);
    expect(shape(cells(d, "5"))).toEqual(["libre:1:libre hasta las 19", "reservas:2:Müller"]);
    expect(shape(cells(d, "6"))).toEqual(["libre:3:libre"]);
    expect(d.rows.map((f) => f.table.id)).toEqual(["1", "2", "5", "6", "7", "8"]);
  });

  it("una reserva liberada llega hasta que se libera; después la mesa queda libre para la siguiente", () => {
    const garcia = booking({ date: TODAY, time: "18:00", tableId: "7", name: "García", arrivedAt: "2026-11-27T21:05:00.000Z", releasedAt: "2026-11-27T22:40:00.000Z" });
    const okafor = booking({ date: TODAY, time: "20:00", tableId: "7", name: "Okafor" });
    const d = day({ tables: TABLES, closures: [], bookings: [garcia, okafor] }, new Date("2026-11-27T22:45:00Z"));
    expect(shape(cells(d, "7"))).toEqual(["reservas:2:García", "reservas:1:Okafor"]);
    const item = (cells(d, "7")[0] as { items: { status: string; text: string }[] }).items[0];
    expect(item).toMatchObject({ status: "liberada", text: "liberada 19:40" });
  });

  it("llegaron, pasó la tolerancia y el nombre accesible completo", () => {
    const dupont = booking({ date: TODAY, time: "18:00", tableId: "1", name: "Dupont" });
    const garcia = booking({ date: TODAY, time: "18:00", tableId: "7", name: "García", arrivedAt: "2026-11-27T21:05:00.000Z" });
    const d = day({ tables: TABLES, closures: [], bookings: [dupont, garcia] });
    const it1 = (cells(d, "1")[0] as { items: Parameters<typeof accessibleName>[0][] }).items[0];
    expect(it1).toMatchObject({ status: "tolerancia", text: "pasó la tolerancia · 18:15", grace: "18:15" });
    expect(accessibleName(it1, "Mesa 1")).toBe("Mesa 1, Dupont, 2 personas, 18:00, pasó la tolerancia a las 18:15");
    expect((cells(d, "7")[0] as { items: { text: string }[] }).items[0].text).toBe("llegaron 18:05");
    // A las 18:10 todavía no pasó.
    const before = day({ tables: TABLES, closures: [], bookings: [dupont] }, new Date("2026-11-27T21:10:00Z"));
    expect((cells(before, "1")[0] as { items: { status: string }[] }).items[0].status).toBe("confirmada");
  });

  it("dos reservas sin forzar en la misma mesa: una celda con las dos, 'revisar mesa'", () => {
    const a = booking({ date: TODAY, time: "18:00", tableId: "8", name: "A" });
    const b = booking({ date: TODAY, time: "20:00", tableId: "8", name: "B" });
    const d = day({ tables: TABLES, closures: [], bookings: [a, b] });
    expect(shape(cells(d, "8"))).toEqual(["reservas:3:A+B"]);
    expect(conflictOf(b, { tables: TABLES, closures: [], bookings: [a, b] })).toBe("la mesa 8 también la tiene A");
    expect(d.review).toHaveLength(2);
  });

  it("mesa inexistente o inactiva: fila 'Sin mesa · revisar' con la razón", () => {
    const inactive = { ...TABLES[2], active: false };
    const tables = [...TABLES.filter((m) => m.id !== "5"), inactive];
    const d = day({ tables, closures: [], bookings: [booking({ date: TODAY, tableId: "3", name: "Sosa" }), booking({ date: TODAY, tableId: "5", name: "Ruiz" })] });
    expect(d.noTable.map((i) => [i.booking.name, i.text])).toEqual([
      ["Sosa", "revisar mesa: la mesa 3 no existe"],
      ["Ruiz", "revisar mesa: la mesa 5 está inactiva"],
    ]);
    expect(d.rows.some((f) => f.table.id === "5")).toBe(false);
  });

  it("compartida: una sola celda con 'N de M lugares' y un botón por reserva", () => {
    const d = day({
      tables: [...TABLES, SHARED],
      closures: [],
      bookings: [booking({ date: TODAY, time: "19:00", tableId: "9", partySize: 1, name: "Lucía", shared: true }), booking({ date: TODAY, time: "20:00", tableId: "9", partySize: 2, name: "Tom", shared: true })],
    });
    expect(cells(d, "9")).toMatchObject([{ type: "compartida", span: 3, taken: 3, max: 8 }]);
    expect(d.groups.find((g) => g.time === "19:00")!.items[0].table).toBe("mesa 9 · 3 de 8 lugares");
  });

  it("resumen y lista: reservas, personas, mesas libres por horario y 'Libres a las 19'", () => {
    const d = day({
      tables: TABLES,
      closures: [],
      bookings: [
        booking({ date: TODAY, time: "18:00", tableId: "1", partySize: 2 }),
        booking({ date: TODAY, time: "20:00", tableId: "8", partySize: 2 }),
        booking({ date: TODAY, time: "18:00", tableId: "6", partySize: 3, status: "cancelada", name: "Pérez" }),
      ],
    });
    expect(d.summary).toEqual({ bookings: 2, partySize: 4, free: [{ time: "18:00", tables: 4 }, { time: "19:00", tables: 4 }, { time: "20:00", tables: 4 }] });
    expect(d.groups.find((g) => g.time === "19:00")!.free).toEqual(["mesa 2", "mesa 5", "mesa 6", "mesa 7"]);
    expect(d.dropped.map((i) => [i.booking.name, i.text])).toEqual([["Pérez", "cancelada"]]);
  });
});

describe("Semana", () => {
  it("abierto, cerrado con motivo, parcial con sus horas y no abre en la planilla", () => {
    const schedules = SCHEDULES.filter((h) => h.weekday !== 2); // los martes no abre
    const snap: Snapshot = {
      tables: TABLES,
      bookings: [booking({ date: "2026-11-28", time: "19:00" })],
      closures: [closure({ id: "C", from: "2026-11-28", to: "2026-11-28", reason: "Franco" }), closure({ id: "H", from: "2026-11-29", to: "2026-11-29", fromTime: "18:00", toTime: "19:00" })],
    };
    const s = buildWeek(schedules, snap, { dias_reserva_max: 4 }, NOW);
    expect(s.map((d) => [d.date, d.status])).toEqual([
      ["2026-11-27", "abierto"],
      ["2026-11-28", "cerrado"],
      ["2026-11-29", "parcial"],
      ["2026-11-30", "abierto"],
      ["2026-12-01", "no_abre"],
    ]);
    expect(s[1]).toMatchObject({ reason: "Franco", bookings: [{ time: "19:00" }] });
    expect(s[2].closedTimes).toEqual([{ id: "H", text: "cerrado de 18 a 19", reason: undefined }]);
  });
});

describe("Avisos", () => {
  it("secciones en orden; el punto de la barra solo con las cuatro primeras", () => {
    const snap = {
      tables: TABLES,
      problems: [{ sheet: "Mesas", row: 9, error: "max_personas: obligatorio" }],
      closures: [closure({ from: "2026-12-01", to: "2026-12-01" })],
      bookings: [
        booking({ date: "2026-11-28", name: "Mail", noticeError: "confirmacion" }),
        booking({ date: "2026-12-01", name: "Cerrada" }),
        booking({ date: "2026-11-28", name: "Sin mesa", tableId: "3" }),
        booking({ date: "2026-11-29", name: "Nueva", createdAt: "2026-11-27T20:00:00.000Z", tableId: "7" }),
        booking({ date: "2026-11-29", name: "Cancelada", status: "cancelada", updatedAt: "2026-11-27T19:00:00.000Z", tableId: "8" }),
      ],
    };
    const a = buildNotices(snap, { tolerancia_min: 15, max_personas_reserva: 6 }, NOW);
    expect(a.emails.map((r) => r.name)).toEqual(["Mail"]);
    expect(a.closed.map((r) => r.name)).toEqual(["Cerrada"]);
    expect(a.review.map((i) => i.booking.name)).toEqual(["Sin mesa"]);
    expect(a.problems.map((p) => p.text)).toEqual(["Mesas, fila 9: max_personas: obligatorio", "Config: max_personas_reserva es 6 y la mesa web más grande es para 4"]);
    expect(a.newBookings.map((r) => r.name)).toEqual(["Nueva"]);
    expect(a.cancellations.map((r) => r.name)).toEqual(["Cancelada"]);
    expect(hasNotices(a)).toBe(true);
    const isEmpty = buildNotices({ tables: TABLES, problems: [], closures: [], bookings: [booking({ date: "2026-11-29", createdAt: "2026-11-27T20:00:00.000Z" })] }, { tolerancia_min: 15, max_personas_reserva: 4 }, NOW);
    expect(hasNotices(isEmpty)).toBe(false);
  });
});
