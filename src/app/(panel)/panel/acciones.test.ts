// Server actions del panel (AD-8): verifican la sesión y la lista de mails en cada pedido, antes de escribir.
// Con DATA_SOURCE=local: planilla en memoria y candado en memoria; cookies() y next/cache simulados.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { falla, ok } from "@/lib/resultado";

const estado = vi.hoisted(() => {
  process.env.PANEL_SECRET = "p".repeat(32);
  return { cookies: new Map<string, string>(), emails: "virginia@elmuro.test", configCaida: false, escrituras: 0 };
});

const cache = vi.hoisted(() => ({ updateTag: vi.fn(), refresh: vi.fn() }));
vi.mock("next/cache", () => ({ updateTag: cache.updateTag, refresh: cache.refresh, cacheTag: () => {}, cacheLife: () => {} }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (n: string) => (estado.cookies.has(n) ? { name: n, value: estado.cookies.get(n) } : undefined),
    set: (n: string, v: string) => void estado.cookies.set(n, v),
  }),
}));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), connection: async () => {} }));

vi.mock("@/lib/container", async () => {
  const local = await import("@/adapters/local");
  const { candadoMemoria } = await import("@/adapters/lock/memoria");
  const { mailerLog } = await import("@/adapters/mail/log");
  const reservas = {
    ...local.reservasRepo,
    async actualizarReserva(...a: Parameters<typeof local.reservasRepo.actualizarReserva>) {
      estado.escrituras++;
      return local.reservasRepo.actualizarReserva(...a);
    },
  };
  const config = {
    leerConfig: async () =>
      estado.configCaida ? falla("servicio_no_disponible" as const) : ok([{ clave: "panel_emails", valor: estado.emails }, { clave: "tolerancia_min", valor: "15" }]),
  };
  const deps = { repo: reservas, candado: candadoMemoria(), mailer: mailerLog(() => {}), entorno: "test", secreto: "s".repeat(40), base: "https://elmuro.test", urlFotoMail: () => undefined, esperaCandadoMs: 100 };
  return {
    getRepos: async () => ({ ...local, config, reservas, carta: local.cartaRepo, horarios: local.horariosRepo }),
    getServiciosReserva: async () => deps,
  };
});

const { accionLlegada, accionCerrar } = await import("./acciones");
const { firmarSesion, nuevaSesion } = await import("@/features/panel/sesion");
const { reiniciarLocal, reservasRepo } = await import("@/adapters/local");
const { HOJAS, reservaACeldas } = await import("@/adapters/sheets/parsers");
const { reserva } = await import("@/features/reservas/fixtures.test-utils");
const { fechaEnChalten } = await import("@/lib/fechas");

const COOKIE = "panel_sesion";
const entrar = (email: string) => estado.cookies.set(COOKIE, firmarSesion(nuevaSesion(email, Date.now()), "p".repeat(32)));
const hoy = reserva({ fecha: fechaEnChalten(new Date()), hora: "18:00", mesaId: "1" });
const llegoEn = async () => {
  const r = await reservasRepo.leerParaEscribir();
  return r.ok ? r.data.reservas.find((x) => x.id === hoy.id)?.llegoEn : "sin lectura";
};

beforeEach(() => {
  estado.cookies.clear();
  estado.emails = "virginia@elmuro.test";
  estado.configCaida = false;
  estado.escrituras = 0;
  cache.updateTag.mockClear();
  reiniciarLocal({ Reservas: [[...HOJAS.Reservas], HOJAS.Reservas.map((c) => reservaACeldas(hoy)[c])] });
});

describe("acciones del panel", () => {
  it("sin cookie: sesion_vencida y no escribe", async () => {
    expect(await accionLlegada(hoy.id, false)).toEqual({ ok: false, error: "sesion_vencida" });
    expect(estado.escrituras).toBe(0);
    expect(await llegoEn()).toBeUndefined();
  });

  it("cookie válida de un mail que ya no está en panel_emails: sesion_vencida y no escribe", async () => {
    entrar("virginia@elmuro.test");
    estado.emails = "otra@elmuro.test";
    expect(await accionLlegada(hoy.id, false)).toEqual({ ok: false, error: "sesion_vencida" });
    expect(estado.escrituras).toBe(0);
  });

  it("Config caída: servicio_no_disponible (banda de error, no 'sin acceso') y no escribe", async () => {
    entrar("virginia@elmuro.test");
    estado.configCaida = true;
    expect(await accionLlegada(hoy.id, false)).toEqual({ ok: false, error: "servicio_no_disponible" });
    expect(estado.escrituras).toBe(0);
  });

  it("mail de la lista (sin importar mayúsculas): escribe y vence hoja:reservas y hoja:bloqueos", async () => {
    entrar("Virginia@ElMuro.test");
    const r = await accionLlegada(hoy.id, false);
    expect(r.ok).toBe(true);
    expect(await llegoEn()).toBeTruthy();
    expect(cache.updateTag).toHaveBeenCalledWith("hoja:reservas");
    expect(cache.updateTag).toHaveBeenCalledWith("hoja:bloqueos");
  });

  it("valores raros del navegador: datos_invalidos sin romper", async () => {
    entrar("virginia@elmuro.test");
    expect(await accionLlegada("x".repeat(65), false)).toEqual({ ok: false, error: "datos_invalidos" });
    expect(await accionLlegada(hoy.id, "si" as unknown as boolean)).toEqual({ ok: false, error: "datos_invalidos" });
    expect(await accionCerrar(null as never)).toEqual({ ok: false, error: "datos_invalidos" });
    expect(await accionCerrar({ desde: "2030-01-01", hasta: "2030-01-01", motivo: 5 as unknown as string })).toEqual({ ok: false, error: "datos_invalidos" });
    expect(estado.escrituras).toBe(0);
  });
});
