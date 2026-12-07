// Availability from the table inventory (AD-4) and the widget window (AD-15), with the launch data:
// tables 1, 7 and 8 for 2; 6 for 3; 5 for 3 or 4; 2 for 4. Times 18, 19 and 20. No shared tables.
import { describe, expect, it } from "vitest";
import { assignTable, closureCovers, queryAvailability, freeUntil, freeSeats, occupies, availabilityByPartySize } from "./tables";
import { SHARED, CONFIG, SCHEDULES, TABLES, closure, booking } from "./fixtures.test-utils";
import type { Snapshot } from "./types";

const F = "2026-11-27"; // Friday
const snap = (s: Partial<Snapshot> = {}): Snapshot => ({ tables: TABLES, bookings: [], closures: [], ...s });
const table = (id: string) => TABLES.find((m) => m.id === id)!;
const assigned = (r: ReturnType<typeof assignTable>) => (r.ok ? r.data.id : r.error);

describe("occupies", () => {
  it("a confirmed booking occupies its table the whole date, also before its time", () => {
    const r = booking({ time: "20:00" });
    expect(occupies(r, F, "18:00")).toBe(true);
    expect(occupies(r, F, "20:00")).toBe(true);
    expect(occupies(r, "2026-11-28", "20:00")).toBe(false);
  });
  it("cancelada and no_vino never occupy", () => {
    expect(occupies(booking({ status: "cancelada" }), F, "20:00")).toBe(false);
    expect(occupies(booking({ status: "no_vino" }), F, "20:00")).toBe(false);
  });
  it("with releasedAt, stops occupying from that instant", () => {
    // 18:40 in El Chaltén = 21:40 UTC
    const r = booking({ time: "18:00", arrivedAt: "2026-11-27T21:05:00Z", releasedAt: "2026-11-27T21:40:00Z" });
    expect(occupies(r, F, "18:00")).toBe(true);
    expect(occupies(r, F, "19:00")).toBe(false);
  });
});

describe("freeSeats and freeUntil", () => {
  it("own table: all or nothing", () => {
    expect(freeSeats(table("5"), F, "19:00", [])).toBe(4);
    expect(freeSeats(table("5"), F, "19:00", [booking({ tableId: "5", partySize: 3 })])).toBe(0);
  });
  it("shared: whatever is left; releasing frees only that booking's seats", () => {
    const a = booking({ tableId: "9", partySize: 3, shared: true });
    const b = booking({ tableId: "9", partySize: 2, shared: true, time: "18:00", releasedAt: "2026-11-27T21:30:00Z" });
    expect(freeSeats(SHARED, F, "18:00", [a, b])).toBe(3);
    expect(freeSeats(SHARED, F, "19:00", [a, b])).toBe(5);
  });
  it("several tables in mesa_id (forced from the panel) all get occupied", () => {
    const r = booking({ tableId: "7, 8", partySize: 4, forced: true });
    expect(freeSeats(table("7"), F, "19:00", [r])).toBe(0);
    expect(freeSeats(table("8"), F, "19:00", [r])).toBe(0);
  });
  it("free until the time of the first unreleased booking", () => {
    expect(freeUntil(table("1"), F, [])).toBeNull();
    expect(freeUntil(table("1"), F, [booking({ time: "20:00" }), booking({ time: "19:00", status: "cancelada" })])).toBe("20:00");
  });
});

describe("assignTable", () => {
  it("couple with a free own table: table 1", () => {
    expect(assigned(assignTable(2, F, "20:00", "web", snap()))).toBe("1");
  });
  it("table 1 already booked at 20: at 18 it is table 7 (the booking occupies the whole date)", () => {
    expect(assigned(assignTable(2, F, "18:00", "web", snap({ bookings: [booking({ time: "20:00", tableId: "1" })] })))).toBe("7");
  });
  it("3 guests: table 6 first (exact fit), then 5", () => {
    expect(assigned(assignTable(3, F, "19:00", "web", snap()))).toBe("6");
    expect(assigned(assignTable(3, F, "19:00", "web", snap({ bookings: [booking({ tableId: "6", partySize: 3 })] })))).toBe("5");
  });
  it("4 guests: table 2 (exact fit) before 5", () => {
    expect(assigned(assignTable(4, F, "19:00", "web", snap()))).toBe("2");
  });
  it("day full for 2: no_availability", () => {
    const bookings = ["1", "7", "8"].map((tableId) => booking({ tableId }));
    expect(assigned(assignTable(2, F, "19:00", "web", snap({ bookings })))).toBe("no_availability");
  });
  it("1 guest with no shared table: no web table fits → large_group", () => {
    expect(assigned(assignTable(1, F, "19:00", "web", snap()))).toBe("large_group");
    expect(assigned(assignTable(5, F, "19:00", "web", snap()))).toBe("large_group");
  });
  it("inactive or non-web tables do not count for the web", () => {
    const tables = TABLES.map((m) => (m.id === "1" ? { ...m, web: false } : m.id === "7" ? { ...m, active: false } : m));
    expect(assigned(assignTable(2, F, "19:00", "web", snap({ tables })))).toBe("8");
    expect(assigned(assignTable(2, F, "19:00", "panel", snap({ tables })))).toBe("1");
  });
  it("with no own table, the shared one with the fewest seats that fits", () => {
    const other = { ...SHARED, id: "10", order: 10 };
    const bookings = [...["1", "7", "8"].map((tableId) => booking({ tableId })), booking({ tableId: "10", partySize: 5, shared: true })];
    expect(assigned(assignTable(2, F, "19:00", "web", snap({ tables: [...TABLES, SHARED, other], bookings })))).toBe("10");
    expect(assigned(assignTable(4, F, "19:00", "web", snap({ tables: [...TABLES, SHARED, other], bookings: [...bookings, booking({ tableId: "2", partySize: 4 }), booking({ tableId: "5", partySize: 4 })] })))).toBe("9");
  });
  it("an active closure covering the time: no table", () => {
    expect(assigned(assignTable(2, F, "19:00", "web", snap({ closures: [closure({ fromTime: "19:00", toTime: "20:00" })] })))).toBe("no_availability");
    expect(assigned(assignTable(2, F, "20:00", "web", snap({ closures: [closure({ fromTime: "19:00", toTime: "20:00" })] })))).toBe("1");
  });
});

describe("closureCovers", () => {
  it("whole days, time ranges and revoked", () => {
    expect(closureCovers(closure({ from: "2026-11-26", to: "2026-11-28" }), F, "19:00")).toBe(true);
    expect(closureCovers(closure({ status: "anulado" }), F, "19:00")).toBe(false);
    expect(closureCovers(closure({ fromTime: "18:00", toTime: "19:00" }), F, "19:00")).toBe(false);
    expect(closureCovers(closure({ fromTime: "18:00", toTime: "19:00" }), F, "18:00")).toBe(true);
  });
});

describe("queryAvailability", () => {
  // Wednesday 25/11/2026, 17:30 in El Chaltén: today 18:00 and 19:00 fall within the lead time.
  const now = new Date("2026-11-25T20:30:00Z");
  const ctx = (s: Partial<Snapshot> = {}) => ({ schedules: SCHEDULES, config: CONFIG, now, snapshot: snap(s) });

  it("from today to today + 30 days, with each time's status", () => {
    const v = queryAvailability(2, ctx());
    expect(v.largeGroup).toBe(false);
    expect(v.days).toHaveLength(31);
    expect(v.days[0]).toEqual({
      date: "2026-11-25",
      status: "free",
      times: [
        { time: "18:00", status: "past", shared: false },
        { time: "19:00", status: "past", shared: false },
        { time: "20:00", status: "free", shared: false },
      ],
    });
  });

  it("day full for 2, free for 3", () => {
    const bookings = ["1", "7", "8"].map((tableId) => booking({ tableId }));
    expect(queryAvailability(2, ctx({ bookings })).days.find((d) => d.date === F)?.status).toBe("full");
    expect(queryAvailability(3, ctx({ bookings })).days.find((d) => d.date === F)?.status).toBe("free");
  });

  it("day closed by a whole-day closure; blocked time", () => {
    const d1 = queryAvailability(2, ctx({ closures: [closure({})] })).days.find((d) => d.date === F)!;
    expect(d1.status).toBe("closed");
    expect(d1.times.every((h) => h.status === "blocked")).toBe(true);
    const d2 = queryAvailability(2, ctx({ closures: [closure({ fromTime: "18:00", toTime: "19:00" })] })).days.find((d) => d.date === F)!;
    expect(d2.status).toBe("free");
    expect(d2.times.map((h) => h.status)).toEqual(["blocked", "free", "free"]);
  });

  it("a day without Horarios does not open", () => {
    const schedules = SCHEDULES.filter((h) => h.weekday !== 5);
    const v = queryAvailability(2, { ...ctx(), schedules });
    expect(v.days.find((d) => d.date === F)).toEqual({ date: F, status: "not_open", times: [] });
  });

  it("1 guest without shared table: large_group; with one: shared and its photo", () => {
    expect(queryAvailability(1, ctx()).largeGroup).toBe(true);
    const d = queryAvailability(1, ctx({ tables: [...TABLES, SHARED] })).days.find((x) => x.date === F)!;
    expect(d).toMatchObject({ status: "shared", photo: "salon" });
    expect(d.times.every((h) => h.status === "shared" && h.shared)).toBe(true);
  });

  it("the widget never receives a table or a booking", () => {
    const all = JSON.stringify(availabilityByPartySize(ctx({ bookings: [booking({ tableId: "1" })] })));
    expect(all).not.toMatch(/mesa|table|Dupont|"id"/i);
  });

  it("from 1 to max_personas_reserva", () => {
    expect(Object.keys(availabilityByPartySize(ctx()))).toEqual(["1", "2", "3", "4"]);
  });

  it("capped at the largest active web table, even if Config says 100", () => {
    const large = { ...ctx(), config: { ...CONFIG, max_personas_reserva: 100 } };
    expect(Object.keys(availabilityByPartySize(large))).toEqual(["1", "2", "3", "4"]);
    const withShared = { ...large, snapshot: snap({ tables: [...TABLES, SHARED, { ...SHARED, id: "11", maxPartySize: 20, web: false }] }) };
    expect(Object.keys(availabilityByPartySize(withShared))).toHaveLength(8);
    expect(availabilityByPartySize({ ...large, snapshot: snap({ tables: [] }) })).toEqual({});
  });
});
