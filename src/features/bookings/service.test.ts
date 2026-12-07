// Booking service (AD-3, AD-5, AD-6, AD-15) with the in-memory local repo, in-memory lock and a test
// mailer. Case matrix from the "Reservas online por mesas" spec.
import { beforeEach, describe, expect, it } from "vitest";
import { resetLocal, bookingsRepo } from "@/adapters/local";
import { memoryLock } from "@/adapters/lock/memory";
import type { Mail, Mailer } from "@/features/notices/port";
import { fail, ok } from "@/lib/result";
import type { BookingInput } from "./contract";
import { sign, cancelLink, bookingPath } from "./link";
import { assignTable } from "./tables";
import type { BookingsRepo } from "./port";
import { cancelBooking, createBooking, viewBooking, type BookingDeps } from "./service";
import { SHARED } from "./fixtures.test-utils";

// Wednesday 25/11/2026, 15:00 in El Chaltén.
const NOW = new Date("2026-11-25T18:00:00Z");
const SECRET = "s".repeat(40);
let n = 0;
const requestId = () => `01JDQ8Z6V3X9K2M4N5P6Q7${String(++n).padStart(4, "0")}`.slice(0, 26);

const input = (e: Partial<BookingInput> = {}): BookingInput => ({
  requestId: requestId(),
  date: "2026-11-25",
  time: "20:00",
  partySize: 2,
  name: "Camille",
  phone: "+33612345678",
  email: "camille@example.com",
  locale: "fr",
  acceptShared: false,
  ...e,
});

function testMailer(shouldFail = false) {
  const sent: Mail[] = [];
  const mailer: Mailer = {
    async send(m) {
      sent.push(m);
      return shouldFail ? fail("mail_failed") : ok(null);
    },
  };
  return { mailer, sent };
}

function deps(p: Partial<BookingDeps> = {}): BookingDeps & { sent: Mail[] } {
  const { mailer, sent } = testMailer();
  return {
    repo: bookingsRepo,
    lock: memoryLock(),
    mailer,
    environment: "test",
    secret: SECRET,
    base: "https://elmuro.test",
    mailPhotoUrl: (c) => `https://elmuro.test/img/${c}-600.jpg`,
    now: () => NOW,
    lockWaitMs: 200,
    sent,
    ...p,
  };
}

/** Local repo with one extra shared table (for the shared-table cases). */
const withShared = (base: BookingsRepo = bookingsRepo): BookingsRepo => ({
  ...base,
  async readForWrite() {
    const r = await base.readForWrite();
    return r.ok ? ok({ ...r.data, tables: [...r.data.tables, SHARED] }) : r;
  },
});

const rows = async () => {
  const r = await bookingsRepo.readSnapshot();
  if (!r.ok) throw new Error("no repo");
  return r.data.bookings;
};

beforeEach(() => resetLocal());

describe("createBooking", () => {
  it("couple, free own table: confirmed at table 1, confirmation mail and the signed link", async () => {
    const d = deps();
    const r = await createBooking(input(), d);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.booking).toMatchObject({ status: "confirmada", tableId: "1", shared: false, source: "web", partySize: 2 });
    expect(r.data.cancelLink).toBe(`https://elmuro.test/fr/reserva/${r.data.booking.id}?f=${sign(r.data.booking.id, SECRET)}`);
    expect(await rows()).toHaveLength(1);
    expect(d.sent).toHaveLength(1);
    expect(d.sent[0]).toMatchObject({ to: "camille@example.com", locale: "fr" });
    expect(d.sent[0].text).toContain("15 minutes");
    expect(d.sent[0].text).toContain(r.data.cancelLink);
    expect(d.sent[0].text).not.toMatch(/table 1\b|mesa 1\b/i);
  });

  it("table 1 booked the same day at 20: at 18 table 7 is assigned", async () => {
    await createBooking(input({ date: "2026-11-27", time: "20:00" }), deps());
    const r = await createBooking(input({ date: "2026-11-27", time: "18:00" }), deps());
    expect(r.ok && r.data.booking.tableId).toBe("7");
  });

  it("day full: no_availability with recomputed availability (the day becomes full)", async () => {
    for (let i = 0; i < 3; i++) expect((await createBooking(input({ date: "2026-11-27" }), deps())).ok).toBe(true);
    const r = await createBooking(input({ date: "2026-11-27", time: "19:00" }), deps());
    expect(r).toMatchObject({ ok: false, error: "no_availability" });
    if (r.ok) return;
    expect(r.availability?.[2].days.find((x) => x.date === "2026-11-27")?.status).toBe("full");
    expect(r.availability?.[3].days.find((x) => x.date === "2026-11-27")?.status).toBe("free");
  });

  it("1 guest without shared table: large_group", async () => {
    expect(await createBooking(input({ partySize: 1 }), deps())).toMatchObject({ ok: false, error: "large_group" });
    expect(await createBooking(input({ partySize: 5 }), deps())).toMatchObject({ ok: false, error: "large_group" });
  });

  it("only shared left and not accepted: shared_only with the photo; with the checkbox, confirmed and shared", async () => {
    const d = deps({ repo: withShared() });
    for (let i = 0; i < 3; i++) await createBooking(input({ date: "2026-11-27" }), d);
    const r = await createBooking(input({ date: "2026-11-27", time: "19:00" }), d);
    expect(r).toMatchObject({ ok: false, error: "shared_only", photo: "salon" });
    const c = await createBooking(input({ date: "2026-11-27", time: "19:00", acceptShared: true }), d);
    expect(c.ok && c.data).toMatchObject({ shared: true, photo: "salon", booking: { tableId: "9", shared: true } });
    const mail = d.sent.at(-1)!;
    expect(mail.html).toContain("https://elmuro.test/img/salon-600.jpg");
    expect(mail.text).toContain("table partagée");
  });

  it("retry with the same requestId: a single row and the same ticket, no second mail", async () => {
    const d = deps();
    const e = input();
    const a = await createBooking(e, d);
    const b = await createBooking(e, d);
    expect(await rows()).toHaveLength(1);
    if (!a.ok || !b.ok) throw new Error("should confirm");
    expect(b.data.booking).toMatchObject(a.data.booking);
    expect(b.data.cancelLink).toBe(a.data.cancelLink);
    expect(d.sent).toHaveLength(1);
  });

  it("same requestId with other data is not a retry: invalid_data, without returning someone else's booking", async () => {
    const d = deps();
    const e = input();
    expect((await createBooking(e, d)).ok).toBe(true);
    for (const change of [{ time: "19:00" }, { date: "2026-11-26" }, { partySize: 3 }, { email: "other@example.com" }])
      expect(await createBooking({ ...e, ...change }, d)).toEqual({ ok: false, error: "invalid_data" });
    const uppercase = await createBooking({ ...e, email: "CAMILLE@example.com", name: "Other name" }, d);
    expect(uppercase.ok).toBe(true);
    // Cancelled: not a retry either.
    await cancelBooking(e.requestId, sign(e.requestId, SECRET), d);
    expect(await createBooking(e, d)).toEqual({ ok: false, error: "invalid_data" });
    expect(await rows()).toHaveLength(1);
  });

  it("outside the window: time the day does not offer, within the lead time, after dias_reserva_max, blocked", async () => {
    const d = deps({ now: () => new Date("2026-11-25T21:30:00Z") }); // 18:30
    expect(await createBooking(input({ time: "21:30" }), d)).toMatchObject({ ok: false, error: "outside_window" });
    expect(await createBooking(input({ time: "19:00" }), d)).toMatchObject({ ok: false, error: "outside_window" });
    expect(await createBooking(input({ date: "2027-01-10" }), d)).toMatchObject({ ok: false, error: "outside_window" });
    resetLocal({ Bloqueos: [["id", "desde", "hasta", "hora_desde", "hora_hasta", "motivo", "estado", "creado_por", "creado_en"], ["B1", "2026-11-27", "2026-11-27", "", "", "", "activo", "", ""]] });
    const r = await createBooking(input({ date: "2026-11-27" }), d);
    expect(r).toMatchObject({ ok: false, error: "outside_window" });
    expect(!r.ok && r.availability?.[2].days.find((x) => x.date === "2026-11-27")?.status).toBe("closed");
  });

  it("lock busy: busy_retry without writing", async () => {
    const lock = memoryLock();
    await lock.acquire("lock:test:reservas", 10_000);
    expect(await createBooking(input(), deps({ lock }))).toEqual({ ok: false, error: "busy_retry" });
    expect(await rows()).toHaveLength(0);
  });

  it("the lock is lock:<env>:reservas and is always released", async () => {
    const lock = memoryLock();
    await createBooking(input(), deps({ lock }));
    expect(await lock.acquire("lock:test:reservas", 10)).not.toBeNull();
  });

  it("spreadsheet down on read or write: service_unavailable", async () => {
    const read: BookingsRepo = { ...bookingsRepo, readForWrite: async () => fail("service_unavailable") };
    expect(await createBooking(input(), deps({ repo: read }))).toEqual({ ok: false, error: "service_unavailable" });
    const write: BookingsRepo = { ...bookingsRepo, addBooking: async () => fail("service_unavailable") };
    expect(await createBooking(input(), deps({ repo: write }))).toEqual({ ok: false, error: "service_unavailable" });
    const exception: BookingsRepo = { ...bookingsRepo, readForWrite: async () => Promise.reject(new Error("503")) };
    const lock = memoryLock();
    expect(await createBooking(input(), deps({ repo: exception, lock }))).toEqual({ ok: false, error: "service_unavailable" });
    expect(await lock.acquire("lock:test:reservas", 10)).not.toBeNull();
  });

  it("does not write if read + write timeout + margin do not fit in the 10 s lock", async () => {
    let t = 0;
    const repo = (read: number): BookingsRepo => ({
      ...bookingsRepo,
      async readForWrite() {
        t += read;
        return bookingsRepo.readForWrite();
      },
    });
    // 5.5 s read + 4 s write + 1 s margin = 10.5 s > 10 s.
    expect(await createBooking(input(), deps({ repo: repo(5_500), ms: () => t }))).toEqual({ ok: false, error: "service_unavailable" });
    expect(await rows()).toHaveLength(0);
    // A 5 s read still just fits.
    t = 0;
    expect((await createBooking(input(), deps({ repo: repo(5_000), ms: () => t }))).ok).toBe(true);
  });

  it("write fails but the row was saved (timeout after success): ticket and mail", async () => {
    const d = deps({
      repo: {
        ...bookingsRepo,
        async addBooking(r) {
          await bookingsRepo.addBooking(r);
          return fail("service_unavailable");
        },
      },
    });
    const r = await createBooking(input(), d);
    expect(r.ok && r.data.booking.tableId).toBe("1");
    expect(await rows()).toHaveLength(1);
    expect(d.sent).toHaveLength(1);
  });

  it("8 s budget exhausted: aborts before writing", async () => {
    let t = 0;
    const slow: BookingsRepo = {
      ...bookingsRepo,
      async readForWrite() {
        t += 8_500;
        return bookingsRepo.readForWrite();
      },
    };
    expect(await createBooking(input(), deps({ repo: slow, ms: () => t }))).toEqual({ ok: false, error: "service_unavailable" });
    expect(await rows()).toHaveLength(0);
  });

  it("mail fails: the booking stays, aviso_error is written and the ticket still goes out", async () => {
    const { mailer } = testMailer(true);
    const r = await createBooking(input(), deps({ mailer }));
    expect(r.ok).toBe(true);
    const [row] = await rows();
    expect(row).toMatchObject({ status: "confirmada", noticeError: "confirmacion" });
  });

  it("10 simultaneous bookings for the last table: only one gets in", async () => {
    // Only table 8 for 2 guests is left that day.
    const d = deps({ lockWaitMs: 5_000 });
    await createBooking(input({ date: "2026-11-28" }), d);
    await createBooking(input({ date: "2026-11-28" }), d);
    const results = await Promise.all(Array.from({ length: 10 }, () => createBooking(input({ date: "2026-11-28", time: "19:00" }), d)));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok).map((r) => !r.ok && r.error)).toEqual(Array(9).fill("no_availability"));
    expect((await rows()).filter((f) => f.date === "2026-11-28")).toHaveLength(3);
  });
});

describe("cancelBooking and the booking page", () => {
  async function created(d = deps()) {
    const r = await createBooking(input({ date: "2026-11-27" }), d);
    if (!r.ok) throw new Error(r.error);
    return r.data.booking;
  }

  it("the GET only displays: active, without changing anything", async () => {
    const r = await created();
    const v = await viewBooking(r.id, sign(r.id, SECRET), deps());
    expect(v).toMatchObject({ status: "active", booking: { id: r.id } });
    expect((await rows())[0].status).toBe("confirmada");
  });

  it("the POST cancels, sends the cancellation mail and frees the table", async () => {
    const d = deps();
    const r = await created(d);
    const c = await cancelBooking(r.id, sign(r.id, SECRET), d);
    expect(c).toMatchObject({ ok: true, data: { status: "cancelada" } });
    expect(d.sent.at(-1)?.subject).toMatch(/annulée/);
    const snap = await bookingsRepo.readSnapshot();
    expect(snap.ok && assignTable(2, "2026-11-27", "20:00", "web", snap.data)).toMatchObject({ ok: true, data: { id: "1" } });
    expect(await viewBooking(r.id, sign(r.id, SECRET), d)).toMatchObject({ status: "cancelled" });
    expect(await cancelBooking(r.id, sign(r.id, SECRET), d)).toEqual({ ok: false, error: "already_cancelled" });
  });

  it("invalid link: bad signature or unknown id, no personal data", async () => {
    const r = await created();
    expect(await viewBooking(r.id, "bad-signature", deps())).toEqual({ status: "invalid" });
    expect(await viewBooking(r.id, sign(r.id, "other-secret-".repeat(3)), deps())).toEqual({ status: "invalid" });
    const missing = "01JDQ8Z6V3X9K2M4N5P6Q7R8S9";
    expect(await viewBooking(missing, sign(missing, SECRET), deps())).toEqual({ status: "invalid" });
    expect(await cancelBooking(missing, sign(missing, SECRET), deps())).toEqual({ ok: false, error: "invalid_link" });
    expect(await cancelBooking(r.id, "x", deps())).toEqual({ ok: false, error: "invalid_link" });
  });

  it("already past: cannot be cancelled", async () => {
    const r = await created();
    const after = deps({ now: () => new Date("2026-11-28T12:00:00Z") });
    expect(await viewBooking(r.id, sign(r.id, SECRET), after)).toMatchObject({ status: "past" });
    expect(await cancelBooking(r.id, sign(r.id, SECRET), after)).toEqual({ ok: false, error: "past" });
  });

  it("valid signature and the cached read still without the row: reads uncached before saying invalid link", async () => {
    const r = await created();
    const old: BookingsRepo = { ...bookingsRepo, readSnapshot: async () => ok({ tables: [], bookings: [], closures: [], problems: [] }) };
    expect(await viewBooking(r.id, sign(r.id, SECRET), deps({ repo: old }))).toMatchObject({ status: "active", booking: { id: r.id } });
    const missing = "01JDQ8Z6V3X9K2M4N5P6Q7R8S9";
    expect(await viewBooking(missing, sign(missing, SECRET), deps({ repo: old }))).toEqual({ status: "invalid" });
  });

  it("spreadsheet down on the page: error", async () => {
    const r = await created();
    const down: BookingsRepo = { ...bookingsRepo, readSnapshot: async () => fail("service_unavailable") };
    expect(await viewBooking(r.id, sign(r.id, SECRET), deps({ repo: down }))).toEqual({ status: "error" });
  });

  it("the path carries the booking's locale prefix", () => {
    expect(bookingPath({ id: "X", locale: "es" }, SECRET)).toMatch(/^\/reserva\/X\?f=/);
    expect(bookingPath({ id: "X", locale: "en" }, SECRET)).toMatch(/^\/en\/reserva\/X\?f=/);
    expect(cancelLink({ id: "X", locale: "fr" }, { secret: SECRET, base: "https://a.b/" })).toMatch(/^https:\/\/a\.b\/fr\/reserva\/X\?f=/);
  });
});
