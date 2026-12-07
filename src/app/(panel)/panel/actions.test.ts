// Server actions del panel (AD-8): verifican la sesión y la lista de mails en cada pedido, antes de escribir.
// Con DATA_SOURCE=local: planilla en memoria y candado en memoria; cookies() y next/cache simulados.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fail, ok } from "@/lib/result";

const status = vi.hoisted(() => {
  process.env.PANEL_SECRET = "p".repeat(32);
  return { cookies: new Map<string, string>(), emails: "virginia@elmuro.test", configDown: false, writes: 0 };
});

const cache = vi.hoisted(() => ({ updateTag: vi.fn(), refresh: vi.fn() }));
vi.mock("next/cache", () => ({ updateTag: cache.updateTag, refresh: cache.refresh, cacheTag: () => {}, cacheLife: () => {} }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (n: string) => (status.cookies.has(n) ? { name: n, value: status.cookies.get(n) } : undefined),
    set: (n: string, v: string) => void status.cookies.set(n, v),
  }),
}));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), connection: async () => {} }));

vi.mock("@/lib/container", async () => {
  const local = await import("@/adapters/local");
  const { memoryLock } = await import("@/adapters/lock/memory");
  const { mailerLog } = await import("@/adapters/mail/log");
  const bookings = {
    ...local.bookingsRepo,
    async updateBooking(...a: Parameters<typeof local.bookingsRepo.updateBooking>) {
      status.writes++;
      return local.bookingsRepo.updateBooking(...a);
    },
  };
  const config = {
    readConfig: async () =>
      status.configDown ? fail("servicio_no_disponible" as const) : ok([{ clave: "panel_emails", valor: status.emails }, { clave: "tolerancia_min", valor: "15" }]),
  };
  const deps = { repo: bookings, lock: memoryLock(), mailer: mailerLog(() => {}), environment: "test", secret: "s".repeat(40), base: "https://elmuro.test", mailPhotoUrl: () => undefined, lockWaitMs: 100 };
  return {
    getRepos: async () => ({ ...local, config, bookings, menu: local.menuRepo, schedules: local.schedulesRepo }),
    getBookingDeps: async () => deps,
  };
});

const { arrivalAction, closeAction } = await import("./actions");
const { signSession, newSession } = await import("@/features/panel/session");
const { resetLocal, bookingsRepo } = await import("@/adapters/local");
const { SHEETS, bookingToCells } = await import("@/adapters/sheets/parsers");
const { booking } = await import("@/features/bookings/fixtures.test-utils");
const { chaltenDate } = await import("@/lib/dates");

const COOKIE = "panel_sesion";
const signIn = (email: string) => status.cookies.set(COOKIE, signSession(newSession(email, Date.now()), "p".repeat(32)));
const today = booking({ date: chaltenDate(new Date()), time: "18:00", tableId: "1" });
const arrivedAt = async () => {
  const r = await bookingsRepo.readForWrite();
  return r.ok ? r.data.bookings.find((x) => x.id === today.id)?.arrivedAt : "sin lectura";
};

beforeEach(() => {
  status.cookies.clear();
  status.emails = "virginia@elmuro.test";
  status.configDown = false;
  status.writes = 0;
  cache.updateTag.mockClear();
  resetLocal({ Reservas: [[...SHEETS.Reservas], SHEETS.Reservas.map((c) => bookingToCells(today)[c])] });
});

describe("acciones del panel", () => {
  it("sin cookie: sesion_vencida y no escribe", async () => {
    expect(await arrivalAction(today.id, false)).toEqual({ ok: false, error: "sesion_vencida" });
    expect(status.writes).toBe(0);
    expect(await arrivedAt()).toBeUndefined();
  });

  it("cookie válida de un mail que ya no está en panel_emails: sesion_vencida y no escribe", async () => {
    signIn("virginia@elmuro.test");
    status.emails = "otra@elmuro.test";
    expect(await arrivalAction(today.id, false)).toEqual({ ok: false, error: "sesion_vencida" });
    expect(status.writes).toBe(0);
  });

  it("Config caída: servicio_no_disponible (banda de error, no 'sin acceso') y no escribe", async () => {
    signIn("virginia@elmuro.test");
    status.configDown = true;
    expect(await arrivalAction(today.id, false)).toEqual({ ok: false, error: "servicio_no_disponible" });
    expect(status.writes).toBe(0);
  });

  it("mail de la lista (sin importar mayúsculas): escribe y vence hoja:reservas y hoja:bloqueos", async () => {
    signIn("Virginia@ElMuro.test");
    const r = await arrivalAction(today.id, false);
    expect(r.ok).toBe(true);
    expect(await arrivedAt()).toBeTruthy();
    expect(cache.updateTag).toHaveBeenCalledWith("hoja:reservas");
    expect(cache.updateTag).toHaveBeenCalledWith("hoja:bloqueos");
  });

  it("valores raros del navegador: datos_invalidos sin romper", async () => {
    signIn("virginia@elmuro.test");
    expect(await arrivalAction("x".repeat(65), false)).toEqual({ ok: false, error: "datos_invalidos" });
    expect(await arrivalAction(today.id, "si" as unknown as boolean)).toEqual({ ok: false, error: "datos_invalidos" });
    expect(await closeAction(null as never)).toEqual({ ok: false, error: "datos_invalidos" });
    expect(await closeAction({ from: "2030-01-01", to: "2030-01-01", reason: 5 as unknown as string })).toEqual({ ok: false, error: "datos_invalidos" });
    expect(status.writes).toBe(0);
  });
});
