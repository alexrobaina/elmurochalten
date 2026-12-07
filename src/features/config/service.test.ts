import { describe, expect, it } from "vitest";
import { buildConfig, getConfig } from "./service";
import { DEFAULT_CONFIG } from "./types";
import { fail } from "@/lib/result";

describe("config", () => {
  it("usa valores por defecto para lo que falta, está vacío o es inválido", () => {
    const c = buildConfig([
      { clave: "max_personas_reserva", valor: "10" },
      { clave: "dias_reserva_max", valor: "" },
      { clave: "tolerancia_min", valor: "mucho" },
      { clave: "capacidad_salon", valor: "40" },
      { clave: "clave_inventada", valor: "x" },
    ]);
    expect(c.max_personas_reserva).toBe(10);
    expect(c.dias_reserva_max).toBe(30);
    expect(c.tolerancia_min).toBe(15);
    expect(c.minutos_anticipacion_min).toBe(120);
    expect("clave_inventada" in c).toBe(false);
    // Claves del modelo viejo de capacidad: ya no existen (AD-16).
    expect("capacidad_salon" in c).toBe(false);
    expect("duracion_mesa_min" in c).toBe(false);
  });

  it("valores por defecto de reservas: 4 personas y 15 minutos de tolerancia", () => {
    expect(DEFAULT_CONFIG.max_personas_reserva).toBe(4);
    expect(DEFAULT_CONFIG.tolerancia_min).toBe(15);
  });

  it("WhatsApp: E.164 sin +, con Argentina por defecto; inválido queda vacío", () => {
    for (const value of ["+54 9 2962 12-3456", "2962 15-123456", "+5492962123456"])
      expect(buildConfig([{ clave: "whatsapp", valor: value }]).whatsapp, value).toBe("5492962123456");
    expect(buildConfig([{ clave: "whatsapp", valor: "123" }]).whatsapp).toBe("");
  });

  it("Instagram: usuario, @usuario o URL con o sin esquema y www.", () => {
    for (const value of ["elmuro", "@elmuro", "instagram.com/elmuro", "www.instagram.com/elmuro/", "https://www.instagram.com/elmuro?hl=es"])
      expect(buildConfig([{ clave: "instagram", valor: value }]).instagram, value).toBe("https://instagram.com/elmuro");
    expect(buildConfig([{ clave: "instagram", valor: "no es un usuario" }]).instagram).toBe("");
  });

  it("normaliza WhatsApp, Instagram y mails del panel", () => {
    const c = buildConfig([
      { clave: "whatsapp", valor: "+54 9 2962 12-3456" },
      { clave: "instagram", valor: "@elmuro" },
      { clave: "panel_emails", valor: "A@x.com, b@X.com" },
    ]);
    expect(c.whatsapp).toBe("5492962123456");
    expect(c.instagram).toBe("https://instagram.com/elmuro");
    expect(c.panel_emails).toEqual(["a@x.com", "b@x.com"]);
  });

  it("si la planilla no responde, valores por defecto", async () => {
    const r = await getConfig({ readConfig: async () => fail("servicio_no_disponible" as const) });
    expect(r).toEqual({ config: DEFAULT_CONFIG, available: false });
  });
});
