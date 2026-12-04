// Server actions de reservas con DATA_SOURCE=local: planilla en memoria, candado en memoria y mails al log.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Mail } from "@/features/avisos/puerto";
import type { DepsReservas } from "@/features/reservas/servicio";

// updateTag observado: cada escritura vence hoja:reservas (AD-10).
const cache = vi.hoisted(() => ({ updateTag: vi.fn() }));
vi.mock("next/cache", () => ({ updateTag: cache.updateTag, cacheTag: () => {}, cacheLife: () => {} }));

// Por defecto, los repos locales reales. `planilla.caida` los hace fallar con una excepción.
const planilla = vi.hoisted(() => ({ caida: false, mails: [] as Mail[], deps: null as DepsReservas | null }));
vi.mock("@/lib/container", async (original) => {
  const real = await original<typeof import("@/lib/container")>();
  const { candadoMemoria } = await import("@/adapters/lock/memoria");
  const { mailerLog } = await import("@/adapters/mail/log");
  const falla = async () => {
    throw new Error("Sheets caído");
  };
  const caidos = () => ({
    carta: { leerCarta: falla },
    config: { leerConfig: falla },
    horarios: { leerHorarios: falla },
    reservas: { leerSnapshot: falla, leerParaEscribir: falla, agregarReserva: falla, actualizarReserva: falla, agregarBloqueo: falla, actualizarBloqueo: falla, escribirBloqueos: falla },
  });
  return {
    getRepos: async () => (planilla.caida ? caidos() : real.getRepos()),
    getServiciosReserva: async () => {
      if (planilla.deps) return planilla.deps;
      const repos = planilla.caida ? caidos() : await real.getRepos();
      // El mailer local: escribe el mail al log (acá, a una lista), nunca a un cliente.
      planilla.deps = {
        repo: repos.reservas,
        candado: candadoMemoria(),
        mailer: mailerLog((s) => planilla.mails.push({ texto: s } as Mail)),
        entorno: "test",
        secreto: "s".repeat(40),
        base: "https://elmuro.test",
        urlFotoMail: () => undefined,
        esperaCandadoMs: 100,
        // Reloj real para la espera del candado (Date está simulado).
        ms: () => performance.now(),
      };
      return planilla.deps;
    },
  };
});

const { reservar, cancelar } = await import("./acciones");
const { reiniciarLocal, reservasRepo } = await import("@/adapters/local");

const formulario = (datos: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(datos)) f.set(k, v);
  return f;
};

let n = 0;
const base = () => ({
  idioma: "es",
  clave: `01JDQ8Z6V3X9K2M4N5P6Q7${String(++n).padStart(4, "0")}`,
  fecha: "2026-11-27",
  hora: "20:00",
  personas: "2",
  nombre: "Lucía",
  telefono: "2966 15-123456",
  email: "lucia@example.com",
});

/** Toma el candado como si otra reserva lo tuviera, y lo suelta a los `ms`: el primer intento (100 ms) no llega. */
async function candadoOcupadoPor(ms: number) {
  const { getServiciosReserva } = await import("@/lib/container");
  const d = (await getServiciosReserva())!;
  const token = await d.candado.tomar("lock:test:reservas", 10_000);
  setTimeout(() => d.candado.soltar("lock:test:reservas", token!), ms);
}

const filasLocales = async () => {
  const r = await reservasRepo.leerSnapshot();
  return r.ok ? r.data.reservas : [];
};

const preparar = () => {
  cache.updateTag.mockClear();
  // Miércoles 25/11/2026, 12:00 en El Chaltén.
  vi.useFakeTimers({ now: new Date("2026-11-25T15:00:00Z"), toFake: ["Date"] });
  reiniciarLocal();
  planilla.deps = null;
  planilla.mails = [];
};

describe("server action reservar", () => {
  beforeEach(preparar);
  afterEach(() => vi.useRealTimers());

  it("confirmada: ticket sin número de mesa, la reserva queda en el repo y el mail sale al log", async () => {
    const r = await reservar({ estado: "inicial" }, formulario(base()));
    expect(r).toMatchObject({ estado: "confirmada", reserva: { fecha: "2026-11-27", hora: "20:00", personas: 2, nombre: "Lucía", compartida: false } });
    if (r.estado !== "confirmada") return;
    expect(JSON.stringify(r)).not.toMatch(/mesa/i);
    expect(r.reserva).not.toHaveProperty("mesaId");
    expect(r.reserva.linkCancelacion).toMatch(/^https:\/\/elmuro\.test\/reserva\/[0-9A-Z]{26}\?f=/);
    const snap = await reservasRepo.leerSnapshot();
    expect(snap.ok && snap.data.reservas).toHaveLength(1);
    expect(planilla.mails).toHaveLength(1);
    expect(planilla.mails[0].texto).toContain("Para: lucia@example.com");
    expect(planilla.mails[0].texto).toContain("Te guardamos la mesa 15 minutos");
  });

  it("vence hoja:reservas después de confirmar", async () => {
    expect((await reservar({ estado: "inicial" }, formulario(base()))).estado).toBe("confirmada");
    expect(cache.updateTag).toHaveBeenCalledWith("hoja:reservas");
  });

  it("candado ocupado en el primer intento: un reintento automático con la misma clave y confirmada", async () => {
    await candadoOcupadoPor(150);
    const r = await reservar({ estado: "inicial" }, formulario(base()));
    expect(r.estado).toBe("confirmada");
    expect(await filasLocales()).toHaveLength(1);
  });

  it("candado ocupado en los dos intentos: ocupado_reintentar con WhatsApp", async () => {
    await candadoOcupadoPor(1_000);
    const r = await reservar({ estado: "inicial" }, formulario(base()));
    expect(r).toMatchObject({ estado: "error", error: "ocupado_reintentar" });
    expect(r.estado === "error" && r.whatsapp).toMatch(/^https:\/\/wa\.me\//);
    await new Promise((ok) => setTimeout(ok, 1_000));
  });

  it("datos inválidos: marca los campos y conserva lo escrito", async () => {
    const r = await reservar({ estado: "inicial" }, formulario({ ...base(), email: "no" }));
    expect(r).toMatchObject({ estado: "error", error: "datos_invalidos", campos: ["email"], valores: { nombre: "Lucía" } });
  });

  it("en inglés y francés el teléfono tiene que traer el código de país", async () => {
    const r = await reservar({ estado: "inicial" }, formulario({ ...base(), idioma: "en" }));
    expect(r).toMatchObject({ estado: "error", error: "datos_invalidos", campos: ["telefono"] });
    const ok = await reservar({ estado: "inicial" }, formulario({ ...base(), idioma: "en", telefono: "+44 7911 123456" }));
    expect(ok.estado).toBe("confirmada");
  });

  it("grupo grande: ofrece WhatsApp", async () => {
    const r = await reservar({ estado: "inicial" }, formulario({ ...base(), personas: "12" }));
    expect(r).toMatchObject({ estado: "error", error: "grupo_grande" });
    expect(r.estado === "error" && r.whatsapp).toMatch(/^https:\/\/wa\.me\//);
  });

  it("1 persona sin mesa que la admita: grupo_grande con la reserva escrita para WhatsApp", async () => {
    const r = await reservar({ estado: "inicial" }, formulario({ ...base(), personas: "1" }));
    expect(r).toMatchObject({ estado: "error", error: "grupo_grande" });
    const mensaje = r.estado === "error" && r.whatsapp ? decodeURIComponent(new URL(r.whatsapp).searchParams.get("text") ?? "") : "";
    for (const parte of ["viernes, 27 de noviembre", "20:00", "Personas: 1", "Lucía"]) expect(mensaje).toContain(parte);
  });

  it("día lleno: sin_cupo con los datos conservados y la ventana nueva", async () => {
    for (let i = 0; i < 3; i++) expect((await reservar({ estado: "inicial" }, formulario(base()))).estado).toBe("confirmada");
    const r = await reservar({ estado: "inicial" }, formulario({ ...base(), hora: "19:00" }));
    expect(r).toMatchObject({ estado: "error", error: "sin_cupo", valores: { nombre: "Lucía", hora: "19:00" } });
    expect(r.estado === "error" && r.ventana?.[2].dias.find((d) => d.fecha === "2026-11-27")?.estado).toBe("completo");
  });

  it("una hora que el día no ofrece: fuera_de_ventana, sin reserva ni WhatsApp", async () => {
    const r = await reservar({ estado: "inicial" }, formulario({ ...base(), hora: "23:59" }));
    expect(r).toMatchObject({ estado: "error", error: "fuera_de_ventana" });
    expect(r).not.toHaveProperty("reserva");
    expect(r).not.toHaveProperty("whatsapp");
  });

  it("una hora de hoy dentro de los 120 min de anticipación: fuera_de_ventana", async () => {
    vi.setSystemTime(new Date("2026-11-25T21:00:00Z")); // 18:00 en El Chaltén
    const r = await reservar({ estado: "inicial" }, formulario({ ...base(), fecha: "2026-11-25", hora: "19:00" }));
    expect(r).toMatchObject({ estado: "error", error: "fuera_de_ventana" });
  });

  it("una fecha después de dias_reserva_max: fuera_de_ventana", async () => {
    const r = await reservar({ estado: "inicial" }, formulario({ ...base(), fecha: "2027-01-10" }));
    expect(r).toMatchObject({ estado: "error", error: "fuera_de_ventana" });
    expect(r).not.toHaveProperty("whatsapp");
  });

  it("honeypot completo: datos_invalidos, sin WhatsApp ni reserva", async () => {
    const r = await reservar({ estado: "inicial" }, formulario({ ...base(), sitio_web: "x" }));
    expect(r).toEqual({ estado: "error", error: "datos_invalidos" });
  });

  it("más de 5 intentos de la misma IP en 10 minutos: ocupado_reintentar con WhatsApp", async () => {
    for (let i = 0; i < 5; i++) await reservar({ estado: "inicial" }, formulario({ ...base(), fecha: `2026-12-0${i + 1}` }));
    const r = await reservar({ estado: "inicial" }, formulario(base()));
    expect(r).toMatchObject({ estado: "error", error: "ocupado_reintentar" });
    expect(r.estado === "error" && r.whatsapp).toMatch(/^https:\/\/wa\.me\//);
  });

  it("si la planilla tira una excepción, igual ofrece WhatsApp con la reserva escrita", async () => {
    planilla.caida = true;
    try {
      const r = await reservar({ estado: "inicial" }, formulario(base()));
      expect(r).toMatchObject({ estado: "error", error: "servicio_no_disponible", reserva: { nombre: "Lucía", personas: 2 } });
      expect(r.estado === "error" && r.whatsapp).toMatch(/^https:\/\/wa\.me\/\?text=/);
    } finally {
      planilla.caida = false;
    }
  });
});

describe("server action cancelar", () => {
  beforeEach(preparar);
  afterEach(() => vi.useRealTimers());

  it("cancela con el link firmado y manda el mail de cancelación", async () => {
    const r = await reservar({ estado: "inicial" }, formulario(base()));
    if (r.estado !== "confirmada") throw new Error("debería confirmar");
    const url = new URL(r.reserva.linkCancelacion);
    const f = formulario({ id: r.reserva.id, f: url.searchParams.get("f") ?? "" });
    cache.updateTag.mockClear();
    expect(await cancelar({ estado: "inicial" }, f)).toEqual({ estado: "cancelada" });
    expect(cache.updateTag).toHaveBeenCalledWith("hoja:reservas");
    expect(planilla.mails.at(-1)?.texto).toContain("Cancelamos tu reserva");
    expect(await cancelar({ estado: "inicial" }, f)).toEqual({ estado: "error", error: "ya_cancelada" });
  });

  it("candado ocupado en el primer intento: un reintento y cancelada", async () => {
    const r = await reservar({ estado: "inicial" }, formulario(base()));
    if (r.estado !== "confirmada") throw new Error("debería confirmar");
    await candadoOcupadoPor(150);
    const f = formulario({ id: r.reserva.id, f: new URL(r.reserva.linkCancelacion).searchParams.get("f") ?? "" });
    expect(await cancelar({ estado: "inicial" }, f)).toEqual({ estado: "cancelada" });
  });

  it("firma mala: link_invalido", async () => {
    expect(await cancelar({ estado: "inicial" }, formulario({ id: "01JDQ8Z6V3X9K2M4N5P6Q7R8S9", f: "x" }))).toEqual({ estado: "error", error: "link_invalido" });
  });
});
