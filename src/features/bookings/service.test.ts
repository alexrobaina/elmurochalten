// Servicio de reservas (AD-3, AD-5, AD-6, AD-15) con el repo local en memoria, candado en memoria y un mailer
// de prueba. Matriz de casos del spec "Reservas online por mesas".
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

// Miércoles 25/11/2026, 15:00 en El Chaltén.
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
      return shouldFail ? fail("mail_fallido") : ok(null);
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

/** Repo local con una mesa compartida de más (para los casos de compartida). */
const withShared = (base: BookingsRepo = bookingsRepo): BookingsRepo => ({
  ...base,
  async readForWrite() {
    const r = await base.readForWrite();
    return r.ok ? ok({ ...r.data, tables: [...r.data.tables, SHARED] }) : r;
  },
});

const rows = async () => {
  const r = await bookingsRepo.readSnapshot();
  if (!r.ok) throw new Error("sin repo");
  return r.data.bookings;
};

beforeEach(() => resetLocal());

describe("crearReserva", () => {
  it("pareja, mesa propia libre: confirmada con la mesa 1, mail de confirmación y el link firmado", async () => {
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

  it("mesa 1 reservada el mismo día a las 20: a las 18 se asigna la 7", async () => {
    await createBooking(input({ date: "2026-11-27", time: "20:00" }), deps());
    const r = await createBooking(input({ date: "2026-11-27", time: "18:00" }), deps());
    expect(r.ok && r.data.booking.tableId).toBe("7");
  });

  it("día lleno: sin_cupo con la ventana recalculada (el día pasa a completo)", async () => {
    for (let i = 0; i < 3; i++) expect((await createBooking(input({ date: "2026-11-27" }), deps())).ok).toBe(true);
    const r = await createBooking(input({ date: "2026-11-27", time: "19:00" }), deps());
    expect(r).toMatchObject({ ok: false, error: "sin_cupo" });
    if (r.ok) return;
    expect(r.availability?.[2].days.find((x) => x.date === "2026-11-27")?.status).toBe("completo");
    expect(r.availability?.[3].days.find((x) => x.date === "2026-11-27")?.status).toBe("libre");
  });

  it("1 persona sin compartida: grupo_grande", async () => {
    expect(await createBooking(input({ partySize: 1 }), deps())).toMatchObject({ ok: false, error: "grupo_grande" });
    expect(await createBooking(input({ partySize: 5 }), deps())).toMatchObject({ ok: false, error: "grupo_grande" });
  });

  it("solo queda compartida y no la aceptó: solo_compartida con la foto; con la casilla, confirmada y compartida", async () => {
    const d = deps({ repo: withShared() });
    for (let i = 0; i < 3; i++) await createBooking(input({ date: "2026-11-27" }), d);
    const r = await createBooking(input({ date: "2026-11-27", time: "19:00" }), d);
    expect(r).toMatchObject({ ok: false, error: "solo_compartida", photo: "salon" });
    const c = await createBooking(input({ date: "2026-11-27", time: "19:00", acceptShared: true }), d);
    expect(c.ok && c.data).toMatchObject({ shared: true, photo: "salon", booking: { tableId: "9", shared: true } });
    const mail = d.sent.at(-1)!;
    expect(mail.html).toContain("https://elmuro.test/img/salon-600.jpg");
    expect(mail.text).toContain("table partagée");
  });

  it("reintento con la misma clave: una sola fila y el mismo ticket, sin otro mail", async () => {
    const d = deps();
    const e = input();
    const a = await createBooking(e, d);
    const b = await createBooking(e, d);
    expect(await rows()).toHaveLength(1);
    if (!a.ok || !b.ok) throw new Error("debería confirmar");
    expect(b.data.booking).toMatchObject(a.data.booking);
    expect(b.data.cancelLink).toBe(a.data.cancelLink);
    expect(d.sent).toHaveLength(1);
  });

  it("la misma clave con otros datos no es un reintento: datos_invalidos, sin devolver la reserva de otro", async () => {
    const d = deps();
    const e = input();
    expect((await createBooking(e, d)).ok).toBe(true);
    for (const change of [{ time: "19:00" }, { date: "2026-11-26" }, { partySize: 3 }, { email: "otra@example.com" }])
      expect(await createBooking({ ...e, ...change }, d)).toEqual({ ok: false, error: "datos_invalidos" });
    const uppercase = await createBooking({ ...e, email: "CAMILLE@example.com", name: "Otro nombre" }, d);
    expect(uppercase.ok).toBe(true);
    // Cancelada: tampoco es un reintento.
    await cancelBooking(e.requestId, sign(e.requestId, SECRET), d);
    expect(await createBooking(e, d)).toEqual({ ok: false, error: "datos_invalidos" });
    expect(await rows()).toHaveLength(1);
  });

  it("fuera de la ventana: hora que el día no ofrece, dentro de la anticipación, después de dias_reserva_max, bloqueada", async () => {
    const d = deps({ now: () => new Date("2026-11-25T21:30:00Z") }); // 18:30
    expect(await createBooking(input({ time: "21:30" }), d)).toMatchObject({ ok: false, error: "fuera_de_ventana" });
    expect(await createBooking(input({ time: "19:00" }), d)).toMatchObject({ ok: false, error: "fuera_de_ventana" });
    expect(await createBooking(input({ date: "2027-01-10" }), d)).toMatchObject({ ok: false, error: "fuera_de_ventana" });
    resetLocal({ Bloqueos: [["id", "desde", "hasta", "hora_desde", "hora_hasta", "motivo", "estado", "creado_por", "creado_en"], ["B1", "2026-11-27", "2026-11-27", "", "", "", "activo", "", ""]] });
    const r = await createBooking(input({ date: "2026-11-27" }), d);
    expect(r).toMatchObject({ ok: false, error: "fuera_de_ventana" });
    expect(!r.ok && r.availability?.[2].days.find((x) => x.date === "2026-11-27")?.status).toBe("cerrado");
  });

  it("candado ocupado: ocupado_reintentar sin escribir", async () => {
    const lock = memoryLock();
    await lock.acquire("lock:test:reservas", 10_000);
    expect(await createBooking(input(), deps({ lock }))).toEqual({ ok: false, error: "ocupado_reintentar" });
    expect(await rows()).toHaveLength(0);
  });

  it("el candado es lock:<entorno>:reservas y se suelta siempre", async () => {
    const lock = memoryLock();
    await createBooking(input(), deps({ lock }));
    expect(await lock.acquire("lock:test:reservas", 10)).not.toBeNull();
  });

  it("planilla caída al leer o al escribir: servicio_no_disponible", async () => {
    const read: BookingsRepo = { ...bookingsRepo, readForWrite: async () => fail("servicio_no_disponible") };
    expect(await createBooking(input(), deps({ repo: read }))).toEqual({ ok: false, error: "servicio_no_disponible" });
    const write: BookingsRepo = { ...bookingsRepo, addBooking: async () => fail("servicio_no_disponible") };
    expect(await createBooking(input(), deps({ repo: write }))).toEqual({ ok: false, error: "servicio_no_disponible" });
    const exception: BookingsRepo = { ...bookingsRepo, readForWrite: async () => Promise.reject(new Error("503")) };
    const lock = memoryLock();
    expect(await createBooking(input(), deps({ repo: exception, lock }))).toEqual({ ok: false, error: "servicio_no_disponible" });
    expect(await lock.acquire("lock:test:reservas", 10)).not.toBeNull();
  });

  it("no escribe si lectura + timeout de escritura + margen no entran en el candado de 10 s", async () => {
    let t = 0;
    const repo = (read: number): BookingsRepo => ({
      ...bookingsRepo,
      async readForWrite() {
        t += read;
        return bookingsRepo.readForWrite();
      },
    });
    // 5,5 s de lectura + 4 s de escritura + 1 s de margen = 10,5 s > 10 s.
    expect(await createBooking(input(), deps({ repo: repo(5_500), ms: () => t }))).toEqual({ ok: false, error: "servicio_no_disponible" });
    expect(await rows()).toHaveLength(0);
    // 5 s de lectura todavía entra justo.
    t = 0;
    expect((await createBooking(input(), deps({ repo: repo(5_000), ms: () => t }))).ok).toBe(true);
  });

  it("falla la escritura pero la fila quedó guardada (timeout después del éxito): ticket y mail", async () => {
    const d = deps({
      repo: {
        ...bookingsRepo,
        async addBooking(r) {
          await bookingsRepo.addBooking(r);
          return fail("servicio_no_disponible");
        },
      },
    });
    const r = await createBooking(input(), d);
    expect(r.ok && r.data.booking.tableId).toBe("1");
    expect(await rows()).toHaveLength(1);
    expect(d.sent).toHaveLength(1);
  });

  it("presupuesto de 8 s agotado: aborta antes de escribir", async () => {
    let t = 0;
    const slow: BookingsRepo = {
      ...bookingsRepo,
      async readForWrite() {
        t += 8_500;
        return bookingsRepo.readForWrite();
      },
    };
    expect(await createBooking(input(), deps({ repo: slow, ms: () => t }))).toEqual({ ok: false, error: "servicio_no_disponible" });
    expect(await rows()).toHaveLength(0);
  });

  it("falla el mail: la reserva queda, se escribe aviso_error y el ticket sale igual", async () => {
    const { mailer } = testMailer(true);
    const r = await createBooking(input(), deps({ mailer }));
    expect(r.ok).toBe(true);
    const [row] = await rows();
    expect(row).toMatchObject({ status: "confirmada", noticeError: "confirmacion" });
  });

  it("10 reservas simultáneas por la última mesa: entra solo una", async () => {
    // Quedan solo la mesa 8 para 2 personas ese día.
    const d = deps({ lockWaitMs: 5_000 });
    await createBooking(input({ date: "2026-11-28" }), d);
    await createBooking(input({ date: "2026-11-28" }), d);
    const results = await Promise.all(Array.from({ length: 10 }, () => createBooking(input({ date: "2026-11-28", time: "19:00" }), d)));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok).map((r) => !r.ok && r.error)).toEqual(Array(9).fill("sin_cupo"));
    expect((await rows()).filter((f) => f.date === "2026-11-28")).toHaveLength(3);
  });
});

describe("cancelarReserva y la página de la reserva", () => {
  async function created(d = deps()) {
    const r = await createBooking(input({ date: "2026-11-27" }), d);
    if (!r.ok) throw new Error(r.error);
    return r.data.booking;
  }

  it("el GET solo muestra: vigente, sin cambiar nada", async () => {
    const r = await created();
    const v = await viewBooking(r.id, sign(r.id, SECRET), deps());
    expect(v).toMatchObject({ status: "vigente", booking: { id: r.id } });
    expect((await rows())[0].status).toBe("confirmada");
  });

  it("el POST cancela, manda el mail de cancelación y libera la mesa", async () => {
    const d = deps();
    const r = await created(d);
    const c = await cancelBooking(r.id, sign(r.id, SECRET), d);
    expect(c).toMatchObject({ ok: true, data: { status: "cancelada" } });
    expect(d.sent.at(-1)?.subject).toMatch(/annulée/);
    const snap = await bookingsRepo.readSnapshot();
    expect(snap.ok && assignTable(2, "2026-11-27", "20:00", "web", snap.data)).toMatchObject({ ok: true, data: { id: "1" } });
    expect(await viewBooking(r.id, sign(r.id, SECRET), d)).toMatchObject({ status: "cancelada" });
    expect(await cancelBooking(r.id, sign(r.id, SECRET), d)).toEqual({ ok: false, error: "ya_cancelada" });
  });

  it("link inválido: firma mala o id inexistente, sin datos personales", async () => {
    const r = await created();
    expect(await viewBooking(r.id, "firma-mala", deps())).toEqual({ status: "invalido" });
    expect(await viewBooking(r.id, sign(r.id, "otro-secreto-".repeat(3)), deps())).toEqual({ status: "invalido" });
    const missing = "01JDQ8Z6V3X9K2M4N5P6Q7R8S9";
    expect(await viewBooking(missing, sign(missing, SECRET), deps())).toEqual({ status: "invalido" });
    expect(await cancelBooking(missing, sign(missing, SECRET), deps())).toEqual({ ok: false, error: "link_invalido" });
    expect(await cancelBooking(r.id, "x", deps())).toEqual({ ok: false, error: "link_invalido" });
  });

  it("ya pasó: no se cancela", async () => {
    const r = await created();
    const after = deps({ now: () => new Date("2026-11-28T12:00:00Z") });
    expect(await viewBooking(r.id, sign(r.id, SECRET), after)).toMatchObject({ status: "pasada" });
    expect(await cancelBooking(r.id, sign(r.id, SECRET), after)).toEqual({ ok: false, error: "pasada" });
  });

  it("firma válida y la lectura cacheada todavía sin la fila: se lee sin caché antes de decir link inválido", async () => {
    const r = await created();
    const old: BookingsRepo = { ...bookingsRepo, readSnapshot: async () => ok({ tables: [], bookings: [], closures: [], problems: [] }) };
    expect(await viewBooking(r.id, sign(r.id, SECRET), deps({ repo: old }))).toMatchObject({ status: "vigente", booking: { id: r.id } });
    const missing = "01JDQ8Z6V3X9K2M4N5P6Q7R8S9";
    expect(await viewBooking(missing, sign(missing, SECRET), deps({ repo: old }))).toEqual({ status: "invalido" });
  });

  it("planilla caída en la página: error", async () => {
    const r = await created();
    const down: BookingsRepo = { ...bookingsRepo, readSnapshot: async () => fail("servicio_no_disponible") };
    expect(await viewBooking(r.id, sign(r.id, SECRET), deps({ repo: down }))).toEqual({ status: "error" });
  });

  it("la ruta lleva el prefijo del idioma de la reserva", () => {
    expect(bookingPath({ id: "X", locale: "es" }, SECRET)).toMatch(/^\/reserva\/X\?f=/);
    expect(bookingPath({ id: "X", locale: "en" }, SECRET)).toMatch(/^\/en\/reserva\/X\?f=/);
    expect(cancelLink({ id: "X", locale: "fr" }, { secret: SECRET, base: "https://a.b/" })).toMatch(/^https:\/\/a\.b\/fr\/reserva\/X\?f=/);
  });
});
