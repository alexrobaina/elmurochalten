// Panel writes (AD-3, AD-5, AD-19, AD-20) with the in-memory local repo, in-memory lock and a test
// mailer. Cases from the matrix of the "Panel del equipo de El Muro" spec.
import { beforeEach, describe, expect, it } from "vitest";
import { resetLocal, bookingsRepo } from "@/adapters/local";
import { memoryLock } from "@/adapters/lock/memory";
import { closureToCells, SHEETS, bookingToCells } from "@/adapters/sheets/parsers";
import type { Mail, Mailer } from "@/features/notices/port";
import { fail, ok } from "@/lib/result";
import type { BookingDeps } from "./lock";
import { freeSeats } from "./tables";
import {
  openDay,
  revokeClosure,
  changeStatus,
  closeDay,
  createClosure,
  createPanelBooking,
  releaseTable,
  markArrival,
  changeBooking,
  resolveNotice,
  type PanelBookingInput,
} from "./panel";
import type { BookingsRepo } from "./port";
import { closure, TABLES, booking } from "./fixtures.test-utils";
import type { Closure, Booking } from "./types";

// Friday 27/11/2026, 18:16 in El Chaltén.
const NOW = new Date("2026-11-27T21:16:00Z");
const TODAY = "2026-11-27";

function mailer(shouldFail = false) {
  const sent: Mail[] = [];
  const m: Mailer = {
    async send(mail) {
      sent.push(mail);
      return shouldFail ? fail("mail_failed") : ok(null);
    },
  };
  return { m, sent };
}

function deps(p: Partial<BookingDeps> & { failMail?: boolean } = {}): BookingDeps & { sent: Mail[] } {
  const { m, sent } = mailer(p.failMail);
  return {
    repo: bookingsRepo,
    lock: memoryLock(),
    mailer: m,
    environment: "test",
    secret: "s".repeat(40),
    base: "https://elmuro.test",
    mailPhotoUrl: () => undefined,
    now: () => NOW,
    lockWaitMs: 100,
    sent,
    ...p,
  };
}

const load = (bookings: Booking[], closures: Closure[] = []) =>
  resetLocal({
    Reservas: [[...SHEETS.Reservas], ...bookings.map((r) => SHEETS.Reservas.map((c) => bookingToCells(r)[c]))],
    Bloqueos: [[...SHEETS.Bloqueos], ...closures.map((b) => SHEETS.Bloqueos.map((c) => closureToCells(b)[c]))],
  });

async function read() {
  const r = await bookingsRepo.readForWrite();
  if (!r.ok) throw new Error("no repo");
  return r.data;
}
const row = async (id: string) => (await read()).bookings.find((r) => r.id === id) as Booking;

let n = 0;
const requestId = () => `01JDQ8Z6V3X9K2M4N5P6Q7${String(++n).padStart(4, "0")}`.slice(0, 26);
const input = (e: Partial<PanelBookingInput> = {}): PanelBookingInput => ({
  requestId: requestId(),
  date: TODAY,
  time: "19:00",
  partySize: 2,
  name: "Smith",
  phone: "+447700900123",
  email: "smith@example.com",
  locale: "en",
  ...e,
});

beforeEach(() => resetLocal());

describe("Arrived and Released", () => {
  it("Arrived writes llego_en and then Released writes liberada_en: the table is free from that instant", async () => {
    const r = booking({ date: TODAY, time: "18:00", tableId: "7", name: "García" });
    load([r]);
    const d = deps();
    const arrival = await markArrival(r.id, {}, d);
    expect(arrival).toMatchObject({ ok: true, data: { booking: { arrivedAt: NOW.toISOString() } } });
    expect((await row(r.id)).arrivedAt).toBe(NOW.toISOString());

    const after = new Date("2026-11-27T22:40:00Z"); // 19:40
    const lib = await releaseTable(r.id, {}, deps({ now: () => after }));
    expect(lib.ok).toBe(true);
    const f = await row(r.id);
    expect(f.releasedAt).toBe(after.toISOString());
    const table7 = TABLES.find((m) => m.id === "7")!;
    expect(freeSeats(table7, TODAY, "20:00", [f])).toBe(2);
    expect(freeSeats(table7, TODAY, "19:00", [f])).toBe(0);
    expect(d.sent).toHaveLength(0);
  });

  it("releasing without llego_en: rejected", async () => {
    const r = booking({ date: TODAY, time: "18:00" });
    load([r]);
    expect(await releaseTable(r.id, {}, deps())).toEqual({ ok: false, error: "no_arrival" });
    expect((await row(r.id)).releasedAt).toBeUndefined();
  });

  it("undoing Arrived clears llego_en and liberada_en; 'Volver a ocupar la mesa' clears only liberada_en", async () => {
    const r = booking({ date: TODAY, time: "18:00", arrivedAt: "2026-11-27T21:05:00.000Z", releasedAt: "2026-11-27T22:40:00.000Z" });
    load([r]);
    await releaseTable(r.id, { undo: true }, deps());
    expect(await row(r.id)).toMatchObject({ arrivedAt: "2026-11-27T21:05:00.000Z", releasedAt: undefined });
    await markArrival(r.id, { undo: true }, deps());
    expect(await row(r.id)).toMatchObject({ arrivedAt: undefined, releasedAt: undefined });
  });

  it("re-occupying a table another booking took leaves it in conflict", async () => {
    const r = booking({ date: TODAY, time: "18:00", tableId: "7", arrivedAt: "2026-11-27T21:05:00.000Z", releasedAt: "2026-11-27T22:40:00.000Z" });
    const other = booking({ date: TODAY, time: "20:00", tableId: "7", name: "Okafor" });
    load([r, other]);
    expect(await releaseTable(r.id, { undo: true }, deps())).toMatchObject({ ok: true, data: { conflict: true } });
  });

  it("only on confirmed bookings from today or yesterday", async () => {
    const tomorrow = booking({ date: "2026-11-28" });
    const yesterday = booking({ date: "2026-11-26", time: "20:00" });
    const cancelled = booking({ date: TODAY, status: "cancelada" });
    load([tomorrow, yesterday, cancelled]);
    expect(await markArrival(tomorrow.id, {}, deps())).toEqual({ ok: false, error: "outside_service" });
    expect((await markArrival(yesterday.id, {}, deps())).ok).toBe(true);
    expect(await markArrival(cancelled.id, {}, deps())).toEqual({ ok: false, error: "invalid_transition" });
    expect(await changeStatus(tomorrow.id, "no_vino", {}, deps())).toEqual({ ok: false, error: "outside_service" });
  });
});

describe("No-show and 'Sí vino'", () => {
  it("no_vino frees the table; 'Sí vino' rechecks the same table if still free", async () => {
    const r = booking({ date: TODAY, time: "18:00", tableId: "1", name: "Dupont" });
    load([r]);
    const d = deps();
    expect((await changeStatus(r.id, "no_vino", {}, d)).ok).toBe(true);
    const f = await row(r.id);
    expect(f.status).toBe("no_vino");
    expect(freeSeats(TABLES.find((m) => m.id === "1")!, TODAY, "19:00", [f])).toBe(2);
    expect(await changeStatus(r.id, "confirmada", {}, d)).toMatchObject({ ok: true, data: { booking: { status: "confirmada", tableId: "1" }, tableChanged: false } });
    expect(d.sent).toHaveLength(0);
  });

  it("'Sí vino' with the table taken by another: assigns another (panel channel)", async () => {
    const r = booking({ date: TODAY, time: "18:00", tableId: "1", status: "no_vino" });
    load([r, booking({ date: TODAY, time: "20:00", tableId: "1", name: "Otra" })]);
    expect(await changeStatus(r.id, "confirmada", {}, deps())).toMatchObject({ ok: true, data: { booking: { tableId: "7" }, tableChanged: true } });
  });

  it("'Sí vino' with no table at all: no_availability with the original table, for 'No pudimos deshacer: la mesa 1 ya está ocupada'", async () => {
    const r = booking({ date: TODAY, time: "18:00", tableId: "1", status: "no_vino" });
    const occupy = ["1", "7", "8"].map((m) => booking({ date: TODAY, time: "19:00", tableId: m, name: `M${m}` }));
    load([r, ...occupy]);
    expect(await changeStatus(r.id, "confirmada", {}, deps())).toEqual({ ok: false, error: "no_availability", detail: { partySize: 2, time: "18:00", table: "1" } });
    expect((await row(r.id)).status).toBe("no_vino");
    // Choosing another table and forcing, it comes back.
    expect(await changeStatus(r.id, "confirmada", { tableIds: ["2"], force: true }, deps())).toMatchObject({ ok: true, data: { booking: { tableId: "2", forced: true } } });
  });

  it("restoring a cancelled booking sends no mail; cancelling from the panel sends cancelacion", async () => {
    const r = booking({ date: "2026-11-28", time: "20:00", locale: "es", email: "x@example.com" });
    load([r]);
    const d = deps();
    expect(await changeStatus(r.id, "cancelada", {}, d)).toMatchObject({ ok: true, data: { mailSent: true } });
    expect(d.sent.map((m) => m.subject)).toEqual(["Cancelamos tu reserva en El Muro"]);
    expect(await changeStatus(r.id, "confirmada", {}, d)).toMatchObject({ ok: true, data: { mailSent: null } });
    expect(d.sent).toHaveLength(1);
  });

  it("cancelling a past booking: it is cancelled, but with no cancellation mail", async () => {
    const past = booking({ date: TODAY, time: "18:00", locale: "es" }); // it is 18:16
    const yesterday = booking({ date: "2026-11-26", time: "20:00", tableId: "7" });
    load([past, yesterday]);
    const d = deps();
    expect(await changeStatus(past.id, "cancelada", {}, d)).toMatchObject({ ok: true, data: { booking: { status: "cancelada" }, mailSent: null } });
    expect(await changeStatus(yesterday.id, "cancelada", {}, d)).toMatchObject({ ok: true, data: { mailSent: null } });
    expect(d.sent).toHaveLength(0);
    expect((await row(past.id)).status).toBe("cancelada");
  });

  it("'Sí vino' for a group at joined tables (7,8): keeps both tables if still free", async () => {
    const r = booking({ date: TODAY, time: "19:00", partySize: 4, tableId: "7,8", forced: true, status: "no_vino" });
    load([r]);
    expect(await changeStatus(r.id, "confirmada", {}, deps())).toMatchObject({ ok: true, data: { booking: { tableId: "7,8", forced: true, status: "confirmada" }, tableChanged: false } });
  });

  it("'Sí vino' at joined tables with one taken by another booking: does not force them on its own", async () => {
    const r = booking({ date: TODAY, time: "19:00", partySize: 4, tableId: "7,8", forced: true, status: "no_vino" });
    load([r, booking({ date: TODAY, time: "20:00", tableId: "8", name: "Camille" }), booking({ date: TODAY, time: "19:00", tableId: "2", partySize: 4 }), booking({ date: TODAY, time: "19:00", tableId: "5", partySize: 4 })]);
    expect(await changeStatus(r.id, "confirmada", {}, deps())).toMatchObject({ ok: false, error: "no_availability" });
  });

  it("invalid transitions", async () => {
    const r = booking({ date: TODAY, status: "cancelada" });
    load([r]);
    expect(await changeStatus(r.id, "no_vino", {}, deps())).toEqual({ ok: false, error: "invalid_transition" });
    expect(await changeStatus("MISSING", "cancelada", {}, deps())).toEqual({ ok: false, error: "not_found" });
  });
});

describe("New", () => {
  it("suggests the table with assignTable (panel channel), no lead time, and always sends the confirmation mail", async () => {
    const d = deps();
    const r = await createPanelBooking(input({ partySize: 4, time: "18:00" }), d);
    expect(r).toMatchObject({ ok: true, data: { isNew: true, mailSent: true, booking: { tableId: "2", source: "panel", forced: false } } });
    expect(d.sent[0].subject).toBe("Your table at El Muro: Friday 27 November, 18:00");
  });

  it("6 guests at 19 with no table: none; with tables 7 and 8 and Force it is saved forced with mesa_id 7,8", async () => {
    expect(await createPanelBooking(input({ partySize: 6 }), deps())).toEqual({ ok: false, error: "large_group", detail: { partySize: 6, time: "19:00" } });
    expect(await createPanelBooking(input({ partySize: 6, tableIds: ["7", "8"] }), deps())).toMatchObject({ ok: false, error: "table_taken", detail: { reason: "several" } });
    const r = await createPanelBooking(input({ partySize: 6, tableIds: ["7", "8"], force: true }), deps());
    expect(r).toMatchObject({ ok: true, data: { booking: { tableId: "7,8", forced: true } } });
    const f = await row((r as { data: { booking: Booking } }).data.booking.id);
    expect(f).toMatchObject({ tableId: "7,8", forced: true });
  });

  it("no availability for 2: no_availability; a chosen table taken: table_taken unless forced", async () => {
    load(["1", "7", "8"].map((m) => booking({ date: TODAY, time: "18:00", tableId: m })));
    expect(await createPanelBooking(input(), deps())).toMatchObject({ ok: false, error: "no_availability" });
    expect(await createPanelBooking(input({ tableIds: ["8"] }), deps())).toEqual({ ok: false, error: "table_taken", detail: { table: "8", time: "19:00", partySize: 2, reason: "taken" } });
    expect(await createPanelBooking(input({ tableIds: ["8"], force: true }), deps())).toMatchObject({ ok: true, data: { booking: { tableId: "8", forced: true } } });
  });

  it("double tap: the same requestId twice is a single booking and a single mail", async () => {
    const d = deps();
    const e = input();
    const [a, b] = await Promise.all([createPanelBooking(e, d), createPanelBooking(e, d)]);
    expect(a.ok && b.ok).toBe(true);
    expect((await read()).bookings).toHaveLength(1);
    expect(d.sent).toHaveLength(1);
  });

  it("closed day: day_closed, with no option to force", async () => {
    load([], [closure({ from: "2026-12-01", to: "2026-12-01" })]);
    expect(await createPanelBooking(input({ date: "2026-12-01" }), deps())).toEqual({ ok: false, error: "day_closed" });
    expect(await createPanelBooking(input({ date: "2026-12-01", tableIds: ["1"], force: true }), deps())).toEqual({ ok: false, error: "day_closed" });
  });

  it("past date or a time not in Horarios: invalid_data", async () => {
    expect(await createPanelBooking(input({ date: "2026-11-26" }), deps())).toEqual({ ok: false, error: "invalid_data", detail: { fields: ["date"] } });
    expect(await createPanelBooking(input({ time: "13:00" }), deps())).toEqual({ ok: false, error: "invalid_data", detail: { fields: ["time"] } });
  });

  it("failing mail: the booking stays and aviso_error is written", async () => {
    const r = await createPanelBooking(input(), deps({ failMail: true }));
    expect(r).toMatchObject({ ok: true, data: { mailSent: false } });
    expect((await read()).bookings[0].noticeError).toBe("confirmacion");
  });
});

describe("Edit and Change table", () => {
  it("Okafor from 3 to 4 at table 6 (for 3) with table 2 taken: moves to table 5 and sends modificacion", async () => {
    const okafor = booking({ date: "2026-11-28", time: "19:00", partySize: 3, tableId: "6", name: "Okafor", locale: "en" });
    load([okafor, booking({ date: "2026-11-28", time: "19:00", partySize: 4, tableId: "2", name: "Lee" })]);
    const d = deps();
    const r = await changeBooking(okafor.id, { partySize: 4 }, d);
    expect(r).toMatchObject({ ok: true, data: { booking: { tableId: "5", partySize: 4 }, previousTable: "6", tableChanged: true, mailSent: true } });
    expect(d.sent[0].subject).toBe("Your El Muro booking has changed: Saturday 28 November, 19:00");
    expect(await row(okafor.id)).toMatchObject({ tableId: "5", partySize: 4 });
  });

  it("no table at all for 4: no_availability and nothing changes", async () => {
    const okafor = booking({ date: "2026-11-28", time: "19:00", partySize: 3, tableId: "6" });
    load([okafor, booking({ date: "2026-11-28", tableId: "2", partySize: 4 }), booking({ date: "2026-11-28", tableId: "5", partySize: 4 })]);
    expect(await changeBooking(okafor.id, { partySize: 4 }, deps())).toEqual({ ok: false, error: "no_availability", detail: { partySize: 4, time: "19:00", table: "6" } });
    expect((await row(okafor.id)).partySize).toBe(3);
  });

  it("editing only the time keeps the table (the booking does not count itself) and sends modificacion", async () => {
    const r = booking({ date: "2026-11-28", time: "19:00", partySize: 3, tableId: "6" });
    load([r]);
    const d = deps();
    expect(await changeBooking(r.id, { time: "20:00" }, d)).toMatchObject({ ok: true, data: { booking: { tableId: "6", time: "20:00" }, tableChanged: false, mailSent: true } });
    expect(d.sent).toHaveLength(1);
  });

  it("editing only the name or note neither notifies nor rechecks", async () => {
    const r = booking({ date: "2026-11-28", note: "ventana" });
    load([r]);
    const d = deps();
    expect(await changeBooking(r.id, { name: "=Dupont", note: "" }, d)).toMatchObject({ ok: true, data: { mailSent: null } });
    expect(await row(r.id)).toMatchObject({ name: "=Dupont", note: undefined });
    expect(d.sent).toHaveLength(0);
  });

  it("changing the day clears llego_en, liberada_en and recordatorio_enviado", async () => {
    const r = booking({ date: TODAY, time: "18:00", arrivedAt: "2026-11-27T21:05:00.000Z", releasedAt: "2026-11-27T22:00:00.000Z", reminderSentAt: "2026-11-26T13:00:00.000Z" });
    load([r]);
    await changeBooking(r.id, { date: "2026-11-29" }, deps());
    expect(await row(r.id)).toMatchObject({ date: "2026-11-29", arrivedAt: undefined, releasedAt: undefined, reminderSentAt: undefined });
  });

  it("editing into a closed day or time: day_closed", async () => {
    const r = booking({ date: "2026-11-28" });
    load([r], [closure({ from: "2026-11-29", to: "2026-11-29", fromTime: "20:00", toTime: "21:00" })]);
    expect(await changeBooking(r.id, { date: "2026-11-29", time: "20:00" }, deps())).toEqual({ ok: false, error: "day_closed" });
  });

  it("Change table: checks with freeSeats; taken → table_taken; with force it is forced; no mail", async () => {
    const r = booking({ date: TODAY, time: "19:00", tableId: "1" });
    load([r, booking({ date: TODAY, time: "19:00", tableId: "8", name: "Camille" })]);
    const d = deps();
    expect(await changeBooking(r.id, { tableIds: ["8"] }, d)).toEqual({ ok: false, error: "table_taken", detail: { table: "8", time: "19:00", partySize: 2, reason: "taken" } });
    expect(await changeBooking(r.id, { tableIds: ["7"] }, d)).toMatchObject({ ok: true, data: { booking: { tableId: "7", forced: false }, tableChanged: true, mailSent: null } });
    expect(await changeBooking(r.id, { tableIds: ["8"], force: true }, d)).toMatchObject({ ok: true, data: { booking: { tableId: "8", forced: true } } });
    expect(d.sent).toHaveLength(0);
  });

  it("a booking on a past day is not edited and sends no mail", async () => {
    const r = booking({ date: "2026-11-26", time: "20:00" });
    load([r]);
    const d = deps();
    expect(await changeBooking(r.id, { partySize: 3 }, d)).toEqual({ ok: false, error: "outside_service" });
    expect((await row(r.id)).partySize).toBe(2);
    expect(d.sent).toHaveLength(0);
  });

  it("editing the time of a group at joined tables (7,8) keeps them, forced", async () => {
    const r = booking({ date: "2026-11-28", time: "19:00", partySize: 6, tableId: "7,8", forced: true });
    load([r]);
    expect(await changeBooking(r.id, { time: "20:00", partySize: 5 }, deps())).toMatchObject({ ok: true, data: { booking: { tableId: "7,8", forced: true, time: "20:00", partySize: 5 }, tableChanged: false } });
  });

  it("Edit and Change table only on confirmada", async () => {
    const r = booking({ date: TODAY, status: "no_vino" });
    load([r]);
    expect(await changeBooking(r.id, { tableIds: ["7"] }, deps())).toEqual({ ok: false, error: "invalid_transition" });
  });
});

describe("Closed days and closures", () => {
  it("closing a day with 2 confirmed: creates the closure and returns the affected bookings; idempotent", async () => {
    load([booking({ date: "2026-12-01", time: "19:00" }), booking({ date: "2026-12-01", time: "20:00", tableId: "7" })]);
    const a = await closeDay("2026-12-01", "Franco", "virginia@elmuro.test", deps());
    expect(a).toMatchObject({ ok: true, data: { closures: [{ from: "2026-12-01", to: "2026-12-01", reason: "Franco", status: "activo", createdBy: "virginia@elmuro.test" }] } });
    expect(a.ok && a.data.affected).toHaveLength(2);
    const b = await closeDay("2026-12-01", undefined, "x", deps());
    expect(b.ok && b.data.closures).toEqual([]);
    expect((await read()).closures).toHaveLength(1);
    // Bookings are not cancelled automatically.
    expect((await read()).bookings.every((r) => r.status === "confirmada")).toBe(true);
  });

  it("opening a day inside a range: revokes the closure and creates 1–2 and 4–5 in the same operation", async () => {
    const range = closure({ id: "B-RANGE", from: "2026-12-01", to: "2026-12-05", reason: "Vacaciones" });
    const times = closure({ id: "B-HOURS", from: "2026-12-03", to: "2026-12-03", fromTime: "18:00", toTime: "19:00" });
    load([], [range, times]);
    const r = await openDay("2026-12-03", "x", deps());
    expect(r).toMatchObject({ ok: true, data: { revoked: ["B-RANGE"] } });
    const active = (await read()).closures.filter((b) => b.status === "activo").map((b) => [b.from, b.to, b.fromTime ?? "", b.reason ?? ""]);
    expect(active).toEqual([
      ["2026-12-03", "2026-12-03", "18:00", ""],
      ["2026-12-01", "2026-12-02", "", "Vacaciones"],
      ["2026-12-04", "2026-12-05", "", "Vacaciones"],
    ]);
  });

  it("opening a day at the edge of the range creates a single piece; opening an open one does nothing", async () => {
    load([], [closure({ id: "B1", from: "2026-12-01", to: "2026-12-02" })]);
    expect(await openDay("2026-12-01", "x", deps())).toMatchObject({ ok: true, data: { revoked: ["B1"], closures: [{ from: "2026-12-02", to: "2026-12-02" }] } });
    expect(await openDay("2026-12-01", "x", deps())).toMatchObject({ ok: true, data: { revoked: [], closures: [] } });
  });

  it("open day uses a single write (writeClosures) and counts it in the budget: without time, writes nothing", async () => {
    load([], [closure({ id: "B1", from: "2026-12-01", to: "2026-12-05" })]);
    let t = 0;
    const calls: unknown[] = [];
    const slow: BookingsRepo = {
      ...bookingsRepo,
      async readForWrite() {
        t += 4000; // the read took 4 s: reread + write no longer fit in the 10 s lock
        return bookingsRepo.readForWrite();
      },
      async writeClosures(c) {
        calls.push(c);
        return bookingsRepo.writeClosures(c);
      },
    };
    expect(await openDay("2026-12-03", "x", deps({ repo: slow, ms: () => t }))).toEqual({ ok: false, error: "service_unavailable" });
    expect(calls).toHaveLength(0);
    t = 0;
    const fast = { ...slow, async readForWrite() { return bookingsRepo.readForWrite(); } };
    expect((await openDay("2026-12-03", "x", deps({ repo: fast, ms: () => t }))).ok).toBe(true);
    expect(calls).toHaveLength(1);
  });

  it("closing some hours and opening them (revokeClosure)", async () => {
    const r = await createClosure({ from: "2026-12-02", to: "2026-12-02", fromTime: "18:00", toTime: "19:00", reason: "Evento" }, "x", deps());
    expect(r.ok).toBe(true);
    const id = r.ok ? r.data.closures[0].id : "";
    expect(await revokeClosure(id, deps())).toMatchObject({ ok: true, data: { revoked: [id] } });
    expect((await read()).closures[0].status).toBe("anulado");
    expect(await createClosure({ from: "2026-12-02", to: "2026-12-01" }, "x", deps())).toMatchObject({ ok: false, error: "invalid_data" });
    expect(await createClosure({ from: "2026-12-02", to: "2026-12-02", fromTime: "19:00", toTime: "18:00" }, "x", deps())).toMatchObject({ ok: false, error: "invalid_data" });
  });
});

describe("spreadsheet down, lock busy and notices", () => {
  it("spreadsheet down: service_unavailable and nothing is marked", async () => {
    const r = booking({ date: TODAY, time: "18:00" });
    load([r]);
    const down: BookingsRepo = { ...bookingsRepo, updateBooking: async () => fail("service_unavailable") };
    expect(await markArrival(r.id, {}, deps({ repo: down }))).toEqual({ ok: false, error: "service_unavailable" });
    expect((await row(r.id)).arrivedAt).toBeUndefined();
    const noRead: BookingsRepo = { ...bookingsRepo, readForWrite: async () => fail("service_unavailable") };
    expect(await closeDay("2026-12-01", undefined, "x", deps({ repo: noRead }))).toEqual({ ok: false, error: "service_unavailable" });
  });

  it("lock busy: busy_retry", async () => {
    const r = booking({ date: TODAY, time: "18:00" });
    load([r]);
    const lock = memoryLock();
    await lock.acquire("lock:test:reservas", 10_000);
    expect(await markArrival(r.id, {}, deps({ lock, lockWaitMs: 50 }))).toEqual({ ok: false, error: "busy_retry" });
  });

  it("'Ya le avisé' clears aviso_error", async () => {
    const r = booking({ date: TODAY, noticeError: "confirmacion" });
    load([r]);
    expect((await resolveNotice(r.id, deps())).ok).toBe(true);
    expect((await row(r.id)).noticeError).toBeUndefined();
  });

  it("writes only the cells that change (AD-14)", async () => {
    const r = booking({ date: TODAY, time: "18:00" });
    load([r]);
    const changes: unknown[] = [];
    const spy: BookingsRepo = { ...bookingsRepo, updateBooking: async (id, c) => (changes.push(c), bookingsRepo.updateBooking(id, c)) };
    await markArrival(r.id, {}, deps({ repo: spy }));
    expect(changes).toEqual([{ arrivedAt: NOW.toISOString(), updatedAt: NOW.toISOString() }]);
  });
});
