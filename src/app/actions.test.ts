// Server actions de reservas con DATA_SOURCE=local: planilla en memoria, candado en memoria y mails al log.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Mail } from "@/features/notices/port";
import type { BookingDeps } from "@/features/bookings/service";

// updateTag observado: cada escritura vence sheet:bookings (AD-10).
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
    const r = await book({ status: "idle" }, form(base()));
    expect(r).toMatchObject({ status: "confirmed", booking: { date: "2026-11-27", time: "20:00", partySize: 2, name: "Lucía", shared: false } });
    if (r.status !== "confirmed") return;
    expect(JSON.stringify(r)).not.toMatch(/mesa/i);
    expect(r.booking).not.toHaveProperty("mesaId");
    expect(r.booking.cancelLink).toMatch(/^https:\/\/elmuro\.test\/reserva\/[0-9A-Z]{26}\?f=/);
    const snap = await bookingsRepo.readSnapshot();
    expect(snap.ok && snap.data.bookings).toHaveLength(1);
    expect(spreadsheet.emails).toHaveLength(1);
    expect(spreadsheet.emails[0].text).toContain("Para: lucia@example.com");
    expect(spreadsheet.emails[0].text).toContain("Te guardamos la mesa 15 minutos");
  });

  it("vence sheet:bookings después de confirmar", async () => {
    expect((await book({ status: "idle" }, form(base()))).status).toBe("confirmed");
    expect(cache.updateTag).toHaveBeenCalledWith("sheet:bookings");
  });

  it("candado ocupado en el primer intento: un reintento automático con la misma clave y confirmada", async () => {
    await lockHeldFor(150);
    const r = await book({ status: "idle" }, form(base()));
    expect(r.status).toBe("confirmed");
    expect(await localRows()).toHaveLength(1);
  });

  it("candado ocupado en los dos intentos: busy_retry con WhatsApp", async () => {
    await lockHeldFor(1_000);
    const r = await book({ status: "idle" }, form(base()));
    expect(r).toMatchObject({ status: "error", error: "busy_retry" });
    expect(r.status === "error" && r.whatsapp).toMatch(/^https:\/\/wa\.me\//);
    await new Promise((ok) => setTimeout(ok, 1_000));
  });

  it("datos inválidos: marca los campos y conserva lo escrito", async () => {
    const r = await book({ status: "idle" }, form({ ...base(), email: "no" }));
    expect(r).toMatchObject({ status: "error", error: "invalid_data", fields: ["email"], values: { name: "Lucía" } });
  });

  it("en inglés y francés el teléfono tiene que traer el código de país", async () => {
    const r = await book({ status: "idle" }, form({ ...base(), locale: "en" }));
    expect(r).toMatchObject({ status: "error", error: "invalid_data", fields: ["phone"] });
    const ok = await book({ status: "idle" }, form({ ...base(), locale: "en", phone: "+44 7911 123456" }));
    expect(ok.status).toBe("confirmed");
  });

  it("grupo grande: ofrece WhatsApp", async () => {
    const r = await book({ status: "idle" }, form({ ...base(), partySize: "12" }));
    expect(r).toMatchObject({ status: "error", error: "large_group" });
    expect(r.status === "error" && r.whatsapp).toMatch(/^https:\/\/wa\.me\//);
  });

  it("1 persona sin mesa que la admita: large_group con la reserva escrita para WhatsApp", async () => {
    const r = await book({ status: "idle" }, form({ ...base(), partySize: "1" }));
    expect(r).toMatchObject({ status: "error", error: "large_group" });
    const message = r.status === "error" && r.whatsapp ? decodeURIComponent(new URL(r.whatsapp).searchParams.get("text") ?? "") : "";
    for (const part of ["viernes, 27 de noviembre", "20:00", "Personas: 1", "Lucía"]) expect(message).toContain(part);
  });

  it("día lleno: no_availability con los datos conservados y la ventana nueva", async () => {
    for (let i = 0; i < 3; i++) expect((await book({ status: "idle" }, form(base()))).status).toBe("confirmed");
    const r = await book({ status: "idle" }, form({ ...base(), time: "19:00" }));
    expect(r).toMatchObject({ status: "error", error: "no_availability", values: { name: "Lucía", time: "19:00" } });
    expect(r.status === "error" && r.availability?.[2].days.find((d) => d.date === "2026-11-27")?.status).toBe("full");
  });

  it("una hora que el día no ofrece: outside_window, sin reserva ni WhatsApp", async () => {
    const r = await book({ status: "idle" }, form({ ...base(), time: "23:59" }));
    expect(r).toMatchObject({ status: "error", error: "outside_window" });
    expect(r).not.toHaveProperty("reserva");
    expect(r).not.toHaveProperty("whatsapp");
  });

  it("una hora de hoy dentro de los 120 min de anticipación: outside_window", async () => {
    vi.setSystemTime(new Date("2026-11-25T21:00:00Z")); // 18:00 en El Chaltén
    const r = await book({ status: "idle" }, form({ ...base(), date: "2026-11-25", time: "19:00" }));
    expect(r).toMatchObject({ status: "error", error: "outside_window" });
  });

  it("una fecha después de dias_reserva_max: outside_window", async () => {
    const r = await book({ status: "idle" }, form({ ...base(), date: "2027-01-10" }));
    expect(r).toMatchObject({ status: "error", error: "outside_window" });
    expect(r).not.toHaveProperty("whatsapp");
  });

  it("honeypot completo: invalid_data, sin WhatsApp ni reserva", async () => {
    const r = await book({ status: "idle" }, form({ ...base(), website: "x" }));
    expect(r).toEqual({ status: "error", error: "invalid_data" });
  });

  it("más de 5 intentos de la misma IP en 10 minutos: busy_retry con WhatsApp", async () => {
    for (let i = 0; i < 5; i++) await book({ status: "idle" }, form({ ...base(), date: `2026-12-0${i + 1}` }));
    const r = await book({ status: "idle" }, form(base()));
    expect(r).toMatchObject({ status: "error", error: "busy_retry" });
    expect(r.status === "error" && r.whatsapp).toMatch(/^https:\/\/wa\.me\//);
  });

  it("si la planilla tira una excepción, igual ofrece WhatsApp con la reserva escrita", async () => {
    spreadsheet.down = true;
    try {
      const r = await book({ status: "idle" }, form(base()));
      expect(r).toMatchObject({ status: "error", error: "service_unavailable", booking: { name: "Lucía", partySize: 2 } });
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
    const r = await book({ status: "idle" }, form(base()));
    if (r.status !== "confirmed") throw new Error("debería confirmar");
    const url = new URL(r.booking.cancelLink);
    const f = form({ id: r.booking.id, f: url.searchParams.get("f") ?? "" });
    cache.updateTag.mockClear();
    expect(await cancel({ status: "idle" }, f)).toEqual({ status: "cancelled" });
    expect(cache.updateTag).toHaveBeenCalledWith("sheet:bookings");
    expect(spreadsheet.emails.at(-1)?.text).toContain("Cancelamos tu reserva");
    expect(await cancel({ status: "idle" }, f)).toEqual({ status: "error", error: "already_cancelled" });
  });

  it("candado ocupado en el primer intento: un reintento y cancelada", async () => {
    const r = await book({ status: "idle" }, form(base()));
    if (r.status !== "confirmed") throw new Error("debería confirmar");
    await lockHeldFor(150);
    const f = form({ id: r.booking.id, f: new URL(r.booking.cancelLink).searchParams.get("f") ?? "" });
    expect(await cancel({ status: "idle" }, f)).toEqual({ status: "cancelled" });
  });

  it("firma mala: invalid_link", async () => {
    expect(await cancel({ status: "idle" }, form({ id: "01JDQ8Z6V3X9K2M4N5P6Q7R8S9", f: "x" }))).toEqual({ status: "error", error: "invalid_link" });
  });
});
