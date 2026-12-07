// Server actions de reservas con DATA_SOURCE=local: planilla en memoria, candado en memoria y mails al log.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Mail } from "@/features/notices/port";
import type { BookingDeps } from "@/features/bookings/service";

// updateTag observado: cada escritura vence hoja:reservas (AD-10).
const cache = vi.hoisted(() => ({ updateTag: vi.fn() }));
vi.mock("next/cache", () => ({ updateTag: cache.updateTag, cacheTag: () => {}, cacheLife: () => {} }));

// Por defecto, los repos locales reales. `planilla.caida` los hace fallar con una excepción.
const spreadsheet = vi.hoisted(() => ({ down: false, emails: [] as Mail[], deps: null as BookingDeps | null }));
vi.mock("@/lib/container", async (original) => {
  const real = await original<typeof import("@/lib/container")>();
  const { memoryLock } = await import("@/adapters/lock/memory");
  const { mailerLog } = await import("@/adapters/mail/log");
  const fail = async () => {
    throw new Error("Sheets caído");
  };
  const down = () => ({
    menu: { readMenu: fail },
    config: { readConfig: fail },
    schedules: { readSchedules: fail },
    bookings: { readSnapshot: fail, readForWrite: fail, addBooking: fail, updateBooking: fail, addClosure: fail, updateClosure: fail, writeClosures: fail },
  });
  return {
    getRepos: async () => (spreadsheet.down ? down() : real.getRepos()),
    getBookingDeps: async () => {
      if (spreadsheet.deps) return spreadsheet.deps;
      const repos = spreadsheet.down ? down() : await real.getRepos();
      // El mailer local: escribe el mail al log (acá, a una lista), nunca a un cliente.
      spreadsheet.deps = {
        repo: repos.bookings,
        lock: memoryLock(),
        mailer: mailerLog((s) => spreadsheet.emails.push({ text: s } as Mail)),
        environment: "test",
        secret: "s".repeat(40),
        base: "https://elmuro.test",
        mailPhotoUrl: () => undefined,
        lockWaitMs: 100,
        // Reloj real para la espera del candado (Date está simulado).
        ms: () => performance.now(),
      };
      return spreadsheet.deps;
    },
  };
});

const { book, cancel } = await import("./actions");
const { resetLocal, bookingsRepo } = await import("@/adapters/local");

const form = (data: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(data)) f.set(k, v);
  return f;
};

let n = 0;
const base = () => ({
  locale: "es",
  requestId: `01JDQ8Z6V3X9K2M4N5P6Q7${String(++n).padStart(4, "0")}`,
  date: "2026-11-27",
  time: "20:00",
  partySize: "2",
  name: "Lucía",
  phone: "2966 15-123456",
  email: "lucia@example.com",
});

/** Toma el candado como si otra reserva lo tuviera, y lo suelta a los `ms`: el primer intento (100 ms) no llega. */
async function lockHeldFor(ms: number) {
  const { getBookingDeps } = await import("@/lib/container");
  const d = (await getBookingDeps())!;
  const token = await d.lock.acquire("lock:test:reservas", 10_000);
  setTimeout(() => d.lock.release("lock:test:reservas", token!), ms);
}

const localRows = async () => {
  const r = await bookingsRepo.readSnapshot();
  return r.ok ? r.data.bookings : [];
};

const prepare = () => {
  cache.updateTag.mockClear();
  // Miércoles 25/11/2026, 12:00 en El Chaltén.
  vi.useFakeTimers({ now: new Date("2026-11-25T15:00:00Z"), toFake: ["Date"] });
  resetLocal();
  spreadsheet.deps = null;
  spreadsheet.emails = [];
};

describe("server action reservar", () => {
  beforeEach(prepare);
  afterEach(() => vi.useRealTimers());

  it("confirmada: ticket sin número de mesa, la reserva queda en el repo y el mail sale al log", async () => {
    const r = await book({ status: "inicial" }, form(base()));
    expect(r).toMatchObject({ status: "confirmada", booking: { date: "2026-11-27", time: "20:00", partySize: 2, name: "Lucía", shared: false } });
    if (r.status !== "confirmada") return;
    expect(JSON.stringify(r)).not.toMatch(/mesa/i);
    expect(r.booking).not.toHaveProperty("mesaId");
    expect(r.booking.cancelLink).toMatch(/^https:\/\/elmuro\.test\/reserva\/[0-9A-Z]{26}\?f=/);
    const snap = await bookingsRepo.readSnapshot();
    expect(snap.ok && snap.data.bookings).toHaveLength(1);
    expect(spreadsheet.emails).toHaveLength(1);
    expect(spreadsheet.emails[0].text).toContain("Para: lucia@example.com");
    expect(spreadsheet.emails[0].text).toContain("Te guardamos la mesa 15 minutos");
  });

  it("vence hoja:reservas después de confirmar", async () => {
    expect((await book({ status: "inicial" }, form(base()))).status).toBe("confirmada");
    expect(cache.updateTag).toHaveBeenCalledWith("hoja:reservas");
  });

  it("candado ocupado en el primer intento: un reintento automático con la misma clave y confirmada", async () => {
    await lockHeldFor(150);
    const r = await book({ status: "inicial" }, form(base()));
    expect(r.status).toBe("confirmada");
    expect(await localRows()).toHaveLength(1);
  });

  it("candado ocupado en los dos intentos: ocupado_reintentar con WhatsApp", async () => {
    await lockHeldFor(1_000);
    const r = await book({ status: "inicial" }, form(base()));
    expect(r).toMatchObject({ status: "error", error: "ocupado_reintentar" });
    expect(r.status === "error" && r.whatsapp).toMatch(/^https:\/\/wa\.me\//);
    await new Promise((ok) => setTimeout(ok, 1_000));
  });

  it("datos inválidos: marca los campos y conserva lo escrito", async () => {
    const r = await book({ status: "inicial" }, form({ ...base(), email: "no" }));
    expect(r).toMatchObject({ status: "error", error: "datos_invalidos", fields: ["email"], values: { name: "Lucía" } });
  });

  it("en inglés y francés el teléfono tiene que traer el código de país", async () => {
    const r = await book({ status: "inicial" }, form({ ...base(), locale: "en" }));
    expect(r).toMatchObject({ status: "error", error: "datos_invalidos", fields: ["phone"] });
    const ok = await book({ status: "inicial" }, form({ ...base(), locale: "en", phone: "+44 7911 123456" }));
    expect(ok.status).toBe("confirmada");
  });

  it("grupo grande: ofrece WhatsApp", async () => {
    const r = await book({ status: "inicial" }, form({ ...base(), partySize: "12" }));
    expect(r).toMatchObject({ status: "error", error: "grupo_grande" });
    expect(r.status === "error" && r.whatsapp).toMatch(/^https:\/\/wa\.me\//);
  });

  it("1 persona sin mesa que la admita: grupo_grande con la reserva escrita para WhatsApp", async () => {
    const r = await book({ status: "inicial" }, form({ ...base(), partySize: "1" }));
    expect(r).toMatchObject({ status: "error", error: "grupo_grande" });
    const message = r.status === "error" && r.whatsapp ? decodeURIComponent(new URL(r.whatsapp).searchParams.get("text") ?? "") : "";
    for (const part of ["viernes, 27 de noviembre", "20:00", "Personas: 1", "Lucía"]) expect(message).toContain(part);
  });

  it("día lleno: sin_cupo con los datos conservados y la ventana nueva", async () => {
    for (let i = 0; i < 3; i++) expect((await book({ status: "inicial" }, form(base()))).status).toBe("confirmada");
    const r = await book({ status: "inicial" }, form({ ...base(), time: "19:00" }));
    expect(r).toMatchObject({ status: "error", error: "sin_cupo", values: { name: "Lucía", time: "19:00" } });
    expect(r.status === "error" && r.availability?.[2].days.find((d) => d.date === "2026-11-27")?.status).toBe("completo");
  });

  it("una hora que el día no ofrece: fuera_de_ventana, sin reserva ni WhatsApp", async () => {
    const r = await book({ status: "inicial" }, form({ ...base(), time: "23:59" }));
    expect(r).toMatchObject({ status: "error", error: "fuera_de_ventana" });
    expect(r).not.toHaveProperty("reserva");
    expect(r).not.toHaveProperty("whatsapp");
  });

  it("una hora de hoy dentro de los 120 min de anticipación: fuera_de_ventana", async () => {
    vi.setSystemTime(new Date("2026-11-25T21:00:00Z")); // 18:00 en El Chaltén
    const r = await book({ status: "inicial" }, form({ ...base(), date: "2026-11-25", time: "19:00" }));
    expect(r).toMatchObject({ status: "error", error: "fuera_de_ventana" });
  });

  it("una fecha después de dias_reserva_max: fuera_de_ventana", async () => {
    const r = await book({ status: "inicial" }, form({ ...base(), date: "2027-01-10" }));
    expect(r).toMatchObject({ status: "error", error: "fuera_de_ventana" });
    expect(r).not.toHaveProperty("whatsapp");
  });

  it("honeypot completo: datos_invalidos, sin WhatsApp ni reserva", async () => {
    const r = await book({ status: "inicial" }, form({ ...base(), website: "x" }));
    expect(r).toEqual({ status: "error", error: "datos_invalidos" });
  });

  it("más de 5 intentos de la misma IP en 10 minutos: ocupado_reintentar con WhatsApp", async () => {
    for (let i = 0; i < 5; i++) await book({ status: "inicial" }, form({ ...base(), date: `2026-12-0${i + 1}` }));
    const r = await book({ status: "inicial" }, form(base()));
    expect(r).toMatchObject({ status: "error", error: "ocupado_reintentar" });
    expect(r.status === "error" && r.whatsapp).toMatch(/^https:\/\/wa\.me\//);
  });

  it("si la planilla tira una excepción, igual ofrece WhatsApp con la reserva escrita", async () => {
    spreadsheet.down = true;
    try {
      const r = await book({ status: "inicial" }, form(base()));
      expect(r).toMatchObject({ status: "error", error: "servicio_no_disponible", booking: { name: "Lucía", partySize: 2 } });
      expect(r.status === "error" && r.whatsapp).toMatch(/^https:\/\/wa\.me\/\?text=/);
    } finally {
      spreadsheet.down = false;
    }
  });
});

describe("server action cancelar", () => {
  beforeEach(prepare);
  afterEach(() => vi.useRealTimers());

  it("cancela con el link firmado y manda el mail de cancelación", async () => {
    const r = await book({ status: "inicial" }, form(base()));
    if (r.status !== "confirmada") throw new Error("debería confirmar");
    const url = new URL(r.booking.cancelLink);
    const f = form({ id: r.booking.id, f: url.searchParams.get("f") ?? "" });
    cache.updateTag.mockClear();
    expect(await cancel({ status: "inicial" }, f)).toEqual({ status: "cancelada" });
    expect(cache.updateTag).toHaveBeenCalledWith("hoja:reservas");
    expect(spreadsheet.emails.at(-1)?.text).toContain("Cancelamos tu reserva");
    expect(await cancel({ status: "inicial" }, f)).toEqual({ status: "error", error: "ya_cancelada" });
  });

  it("candado ocupado en el primer intento: un reintento y cancelada", async () => {
    const r = await book({ status: "inicial" }, form(base()));
    if (r.status !== "confirmada") throw new Error("debería confirmar");
    await lockHeldFor(150);
    const f = form({ id: r.booking.id, f: new URL(r.booking.cancelLink).searchParams.get("f") ?? "" });
    expect(await cancel({ status: "inicial" }, f)).toEqual({ status: "cancelada" });
  });

  it("firma mala: link_invalido", async () => {
    expect(await cancel({ status: "inicial" }, form({ id: "01JDQ8Z6V3X9K2M4N5P6Q7R8S9", f: "x" }))).toEqual({ status: "error", error: "link_invalido" });
  });
});
