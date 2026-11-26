// Matriz "Reserva enviada": el submit del widget devuelve servicio_no_disponible con el link de WhatsApp
// que lleva día, hora, personas y nombre (datos locales).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reservar } from "./acciones";

// Por defecto, los repos reales (datos locales). `planilla.caida` los hace fallar con una excepción.
const planilla = vi.hoisted(() => ({ caida: false }));
vi.mock("@/lib/container", async (original) => {
  const real = await original<typeof import("@/lib/container")>();
  const falla = async () => {
    throw new Error("Sheets caído");
  };
  return {
    getRepos: async () =>
      planilla.caida ? { carta: { leerCarta: falla }, config: { leerConfig: falla }, horarios: { leerHorarios: falla } } : real.getRepos(),
  };
});

const formulario = (datos: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(datos)) f.set(k, v);
  return f;
};

const base = {
  idioma: "es",
  clave: "01JDQ8Z6V3X9K2M4N5P6Q7R8S9",
  fecha: "2026-11-27",
  hora: "20:30",
  personas: "3",
  nombre: "Lucía",
  telefono: "2966 15-123456",
  email: "lucia@example.com",
};

describe("server action reservar (provisoria)", () => {
  // Martes 25/11/2026, 12:00 en El Chaltén.
  beforeEach(() => vi.useFakeTimers({ now: new Date("2026-11-25T15:00:00Z"), toFake: ["Date"] }));
  afterEach(() => vi.useRealTimers());

  it("servicio_no_disponible con la reserva escrita para WhatsApp", async () => {
    const r = await reservar({ estado: "inicial" }, formulario(base));
    expect(r).toMatchObject({ estado: "error", error: "servicio_no_disponible", reserva: { fecha: "2026-11-27", hora: "20:30", personas: 3, nombre: "Lucía" } });
    if (r.estado !== "error" || !r.whatsapp) throw new Error("sin link");
    const mensaje = decodeURIComponent(new URL(r.whatsapp).searchParams.get("text") ?? "");
    for (const parte of ["viernes, 27 de noviembre", "20:30", "Personas: 3", "Lucía"]) expect(mensaje).toContain(parte);
  });

  it("datos inválidos: marca los campos y conserva lo escrito", async () => {
    const r = await reservar({ estado: "inicial" }, formulario({ ...base, email: "no" }));
    expect(r).toMatchObject({ estado: "error", error: "datos_invalidos", campos: ["email"], valores: { nombre: "Lucía" } });
  });

  it("grupo grande: ofrece WhatsApp", async () => {
    const r = await reservar({ estado: "inicial" }, formulario({ ...base, personas: "12" }));
    expect(r).toMatchObject({ estado: "error", error: "grupo_grande" });
    expect(r.estado === "error" && r.whatsapp).toMatch(/^https:\/\/wa\.me\//);
  });

  it("una hora que el día no ofrece: fuera_de_ventana, sin reserva ni WhatsApp", async () => {
    const r = await reservar({ estado: "inicial" }, formulario({ ...base, hora: "23:59" }));
    expect(r).toMatchObject({ estado: "error", error: "fuera_de_ventana" });
    expect(r).not.toHaveProperty("reserva");
    expect(r).not.toHaveProperty("whatsapp");
  });

  it("una hora de hoy dentro de los 120 min de anticipación: fuera_de_ventana", async () => {
    vi.setSystemTime(new Date("2026-11-25T22:00:00Z")); // 19:00 en El Chaltén
    const r = await reservar({ estado: "inicial" }, formulario({ ...base, fecha: "2026-11-25", hora: "20:00" }));
    expect(r).toMatchObject({ estado: "error", error: "fuera_de_ventana" });
    expect(r).not.toHaveProperty("reserva");
    expect(r).not.toHaveProperty("whatsapp");
  });

  it("una fecha después de dias_reserva_max: fuera_de_ventana", async () => {
    const r = await reservar({ estado: "inicial" }, formulario({ ...base, fecha: "2027-01-10" }));
    expect(r).toMatchObject({ estado: "error", error: "fuera_de_ventana" });
    expect(r).not.toHaveProperty("whatsapp");
  });

  it("honeypot completo: datos_invalidos, sin WhatsApp ni reserva", async () => {
    const r = await reservar({ estado: "inicial" }, formulario({ ...base, sitio_web: "x" }));
    expect(r).toEqual({ estado: "error", error: "datos_invalidos" });
  });

  it("si la planilla tira una excepción, igual ofrece WhatsApp con la reserva escrita", async () => {
    planilla.caida = true;
    try {
      const r = await reservar({ estado: "inicial" }, formulario(base));
      expect(r).toMatchObject({ estado: "error", error: "servicio_no_disponible", reserva: { nombre: "Lucía", personas: 3 } });
      expect(r.estado === "error" && r.whatsapp).toMatch(/^https:\/\/wa\.me\/\?text=/);
    } finally {
      planilla.caida = false;
    }
  });
});
