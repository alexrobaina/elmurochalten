import { describe, expect, it } from "vitest";
import { linkReservaWhatsapp, mensajeReserva } from "./whatsapp";
import { normalizarTelefono, validarEntrada } from "./validacion";

const reserva = { fecha: "2026-11-27", hora: "20:30", personas: 3, nombre: "Lucía" };

describe("salida por WhatsApp", () => {
  it("el mensaje lleva día, hora, personas y nombre en el idioma", () => {
    const es = mensajeReserva(reserva, "es");
    expect(es).toContain("viernes, 27 de noviembre");
    expect(es).toContain("20:30");
    expect(es).toContain("Personas: 3\n");
    expect(es).not.toMatch(/3 personas/);
    expect(mensajeReserva(reserva, "en")).toContain("Guests: 3\n");
    expect(mensajeReserva(reserva, "fr")).toContain("Personnes : 3\n");
    expect(es).toContain("Lucía");
    expect(mensajeReserva(reserva, "fr")).toContain("vendredi 27 novembre");
    expect(mensajeReserva({ ...reserva, personas: 1, nota: "sin TACC" }, "en")).toMatch(/Guests: 1\n.*\nSpecial request: sin TACC$/s);
  });

  it("link wa.me con el número de Config, o sin número si falta", () => {
    expect(linkReservaWhatsapp("5492962000000", reserva, "es")).toMatch(/^https:\/\/wa\.me\/5492962000000\?text=Hola%20El%20Muro/);
    expect(linkReservaWhatsapp("", reserva, "es")).toMatch(/^https:\/\/wa\.me\/\?text=/);
  });
});

describe("validación de la entrada (AD-15)", () => {
  const base = {
    clave: "01JDQ8Z6V3X9K2M4N5P6Q7R8S9",
    fecha: "2026-11-27",
    hora: "20:30",
    personas: "2",
    nombre: " Lucía ",
    telefono: "2966 15-123456",
    email: "lucia@example.com",
    idioma: "es",
  };

  it("normaliza el teléfono a E.164 con AR por defecto", () => {
    expect(normalizarTelefono("+54 9 11 2345-6789")).toBe("+5491123456789");
    expect(normalizarTelefono("abc")).toBeNull();
  });

  it("acepta una entrada válida y la deja normalizada", () => {
    const r = validarEntrada(base);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data).toMatchObject({ nombre: "Lucía", personas: 2 });
    if (r.ok) expect(r.data.telefono).toMatch(/^\+54/);
  });

  it("marca los campos inválidos", () => {
    const r = validarEntrada({ ...base, email: "no", fecha: "2026-02-30", clave: "x" });
    expect(r).toEqual({ ok: false, campos: expect.arrayContaining(["email", "fecha", "clave"]) });
  });
});
