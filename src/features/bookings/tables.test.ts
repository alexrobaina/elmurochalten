// Cupo por inventario de mesas (AD-4) y ventana del widget (AD-15), con los datos de lanzamiento:
// mesas 1, 7 y 8 para 2; 6 para 3; 5 para 3 o 4; 2 para 4. Horarios 18, 19 y 20. Sin compartidas.
import { describe, expect, it } from "vitest";
import { assignTable, closureCovers, queryAvailability, freeUntil, freeSeats, occupies, availabilityByPartySize } from "./tables";
import { SHARED, CONFIG, SCHEDULES, TABLES, closure, booking } from "./fixtures.test-utils";
import type { Snapshot } from "./types";

const F = "2026-11-27"; // viernes
const snap = (s: Partial<Snapshot> = {}): Snapshot => ({ tables: TABLES, bookings: [], closures: [], ...s });
const table = (id: string) => TABLES.find((m) => m.id === id)!;
const assigned = (r: ReturnType<typeof assignTable>) => (r.ok ? r.data.id : r.error);

describe("ocupa", () => {
  it("una confirmada ocupa su mesa toda la fecha, también antes de su hora", () => {
    const r = booking({ time: "20:00" });
    expect(occupies(r, F, "18:00")).toBe(true);
    expect(occupies(r, F, "20:00")).toBe(true);
    expect(occupies(r, "2026-11-28", "20:00")).toBe(false);
  });
  it("cancelada y no_vino nunca ocupan", () => {
    expect(occupies(booking({ status: "cancelada" }), F, "20:00")).toBe(false);
    expect(occupies(booking({ status: "no_vino" }), F, "20:00")).toBe(false);
  });
  it("con liberada_en, deja de ocupar desde ese instante", () => {
    // 18:40 de El Chaltén = 21:40 UTC
    const r = booking({ time: "18:00", arrivedAt: "2026-11-27T21:05:00Z", releasedAt: "2026-11-27T21:40:00Z" });
    expect(occupies(r, F, "18:00")).toBe(true);
    expect(occupies(r, F, "19:00")).toBe(false);
  });
});

describe("lugaresLibres y libreHasta", () => {
  it("mesa propia: todo o nada", () => {
    expect(freeSeats(table("5"), F, "19:00", [])).toBe(4);
    expect(freeSeats(table("5"), F, "19:00", [booking({ tableId: "5", partySize: 3 })])).toBe(0);
  });
  it("compartida: lo que queda; liberar devuelve solo los lugares de esa reserva", () => {
    const a = booking({ tableId: "9", partySize: 3, shared: true });
    const b = booking({ tableId: "9", partySize: 2, shared: true, time: "18:00", releasedAt: "2026-11-27T21:30:00Z" });
    expect(freeSeats(SHARED, F, "18:00", [a, b])).toBe(3);
    expect(freeSeats(SHARED, F, "19:00", [a, b])).toBe(5);
  });
  it("varias mesas en mesa_id (forzada desde el panel) ocupan todas", () => {
    const r = booking({ tableId: "7, 8", partySize: 4, forced: true });
    expect(freeSeats(table("7"), F, "19:00", [r])).toBe(0);
    expect(freeSeats(table("8"), F, "19:00", [r])).toBe(0);
  });
  it("libre hasta la hora de la primera reserva sin liberar", () => {
    expect(freeUntil(table("1"), F, [])).toBeNull();
    expect(freeUntil(table("1"), F, [booking({ time: "20:00" }), booking({ time: "19:00", status: "cancelada" })])).toBe("20:00");
  });
});

describe("asignarMesa", () => {
  it("pareja con mesa propia libre: la mesa 1", () => {
    expect(assigned(assignTable(2, F, "20:00", "web", snap()))).toBe("1");
  });
  it("la mesa 1 ya reservada a las 20: a las 18 va la 7 (la reserva ocupa la fecha entera)", () => {
    expect(assigned(assignTable(2, F, "18:00", "web", snap({ bookings: [booking({ time: "20:00", tableId: "1" })] })))).toBe("7");
  });
  it("3 personas: primero la 6 (justa), después la 5", () => {
    expect(assigned(assignTable(3, F, "19:00", "web", snap()))).toBe("6");
    expect(assigned(assignTable(3, F, "19:00", "web", snap({ bookings: [booking({ tableId: "6", partySize: 3 })] })))).toBe("5");
  });
  it("4 personas: la 2 (justa) antes que la 5", () => {
    expect(assigned(assignTable(4, F, "19:00", "web", snap()))).toBe("2");
  });
  it("día lleno para 2: sin_cupo", () => {
    const bookings = ["1", "7", "8"].map((tableId) => booking({ tableId }));
    expect(assigned(assignTable(2, F, "19:00", "web", snap({ bookings })))).toBe("sin_cupo");
  });
  it("1 persona sin compartida: ninguna mesa web la admite → grupo_grande", () => {
    expect(assigned(assignTable(1, F, "19:00", "web", snap()))).toBe("grupo_grande");
    expect(assigned(assignTable(5, F, "19:00", "web", snap()))).toBe("grupo_grande");
  });
  it("mesas inactivas o fuera de la web no cuentan para la web", () => {
    const tables = TABLES.map((m) => (m.id === "1" ? { ...m, web: false } : m.id === "7" ? { ...m, active: false } : m));
    expect(assigned(assignTable(2, F, "19:00", "web", snap({ tables })))).toBe("8");
    expect(assigned(assignTable(2, F, "19:00", "panel", snap({ tables })))).toBe("1");
  });
  it("si no hay propia, la compartida con menos lugares que alcance", () => {
    const other = { ...SHARED, id: "10", order: 10 };
    const bookings = [...["1", "7", "8"].map((tableId) => booking({ tableId })), booking({ tableId: "10", partySize: 5, shared: true })];
    expect(assigned(assignTable(2, F, "19:00", "web", snap({ tables: [...TABLES, SHARED, other], bookings })))).toBe("10");
    expect(assigned(assignTable(4, F, "19:00", "web", snap({ tables: [...TABLES, SHARED, other], bookings: [...bookings, booking({ tableId: "2", partySize: 4 }), booking({ tableId: "5", partySize: 4 })] })))).toBe("9");
  });
  it("un bloqueo activo que cubre la hora: sin mesa", () => {
    expect(assigned(assignTable(2, F, "19:00", "web", snap({ closures: [closure({ fromTime: "19:00", toTime: "20:00" })] })))).toBe("sin_cupo");
    expect(assigned(assignTable(2, F, "20:00", "web", snap({ closures: [closure({ fromTime: "19:00", toTime: "20:00" })] })))).toBe("1");
  });
});

describe("bloqueoCubre", () => {
  it("días enteros, horas y anulados", () => {
    expect(closureCovers(closure({ from: "2026-11-26", to: "2026-11-28" }), F, "19:00")).toBe(true);
    expect(closureCovers(closure({ status: "anulado" }), F, "19:00")).toBe(false);
    expect(closureCovers(closure({ fromTime: "18:00", toTime: "19:00" }), F, "19:00")).toBe(false);
    expect(closureCovers(closure({ fromTime: "18:00", toTime: "19:00" }), F, "18:00")).toBe(true);
  });
});

describe("consultarVentana", () => {
  // Miércoles 25/11/2026, 17:30 en El Chaltén: hoy 18:00 y 19:00 quedan dentro de la anticipación.
  const now = new Date("2026-11-25T20:30:00Z");
  const ctx = (s: Partial<Snapshot> = {}) => ({ schedules: SCHEDULES, config: CONFIG, now, snapshot: snap(s) });

  it("de hoy a hoy + 30 días, con el estado de cada hora", () => {
    const v = queryAvailability(2, ctx());
    expect(v.largeGroup).toBe(false);
    expect(v.days).toHaveLength(31);
    expect(v.days[0]).toEqual({
      date: "2026-11-25",
      status: "libre",
      times: [
        { time: "18:00", status: "pasada", shared: false },
        { time: "19:00", status: "pasada", shared: false },
        { time: "20:00", status: "libre", shared: false },
      ],
    });
  });

  it("día completo para 2, libre para 3", () => {
    const bookings = ["1", "7", "8"].map((tableId) => booking({ tableId }));
    expect(queryAvailability(2, ctx({ bookings })).days.find((d) => d.date === F)?.status).toBe("completo");
    expect(queryAvailability(3, ctx({ bookings })).days.find((d) => d.date === F)?.status).toBe("libre");
  });

  it("día cerrado por bloqueo de día entero; hora bloqueada", () => {
    const d1 = queryAvailability(2, ctx({ closures: [closure({})] })).days.find((d) => d.date === F)!;
    expect(d1.status).toBe("cerrado");
    expect(d1.times.every((h) => h.status === "bloqueada")).toBe(true);
    const d2 = queryAvailability(2, ctx({ closures: [closure({ fromTime: "18:00", toTime: "19:00" })] })).days.find((d) => d.date === F)!;
    expect(d2.status).toBe("libre");
    expect(d2.times.map((h) => h.status)).toEqual(["bloqueada", "libre", "libre"]);
  });

  it("un día sin Horarios no abre", () => {
    const schedules = SCHEDULES.filter((h) => h.weekday !== 5);
    const v = queryAvailability(2, { ...ctx(), schedules });
    expect(v.days.find((d) => d.date === F)).toEqual({ date: F, status: "no_abre", times: [] });
  });

  it("1 persona sin compartida: grupo_grande; con compartida: compartida y su foto", () => {
    expect(queryAvailability(1, ctx()).largeGroup).toBe(true);
    const d = queryAvailability(1, ctx({ tables: [...TABLES, SHARED] })).days.find((x) => x.date === F)!;
    expect(d).toMatchObject({ status: "compartida", photo: "salon" });
    expect(d.times.every((h) => h.status === "compartida" && h.shared)).toBe(true);
  });

  it("al widget nunca le llega una mesa ni una reserva", () => {
    const all = JSON.stringify(availabilityByPartySize(ctx({ bookings: [booking({ tableId: "1" })] })));
    expect(all).not.toMatch(/mesa|Dupont|"id"/i);
  });

  it("de 1 a max_personas_reserva", () => {
    expect(Object.keys(availabilityByPartySize(ctx()))).toEqual(["1", "2", "3", "4"]);
  });

  it("sin pasar de la mesa web activa más grande, aunque Config diga 100", () => {
    const large = { ...ctx(), config: { ...CONFIG, max_personas_reserva: 100 } };
    expect(Object.keys(availabilityByPartySize(large))).toEqual(["1", "2", "3", "4"]);
    const withShared = { ...large, snapshot: snap({ tables: [...TABLES, SHARED, { ...SHARED, id: "11", maxPartySize: 20, web: false }] }) };
    expect(Object.keys(availabilityByPartySize(withShared))).toHaveLength(8);
    expect(availabilityByPartySize({ ...large, snapshot: snap({ tables: [] }) })).toEqual({});
  });
});
