import { describe, expect, it } from "vitest";
import { buildConfig, getConfig } from "./service";
import { DEFAULT_CONFIG } from "./types";
import { fail } from "@/lib/result";

describe("config", () => {
  it("uses defaults for missing, empty or invalid values", () => {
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
    // Keys from the old capacity model: they no longer exist (AD-16).
    expect("capacidad_salon" in c).toBe(false);
    expect("duracion_mesa_min" in c).toBe(false);
  });

  it("booking defaults: 4 guests and a 15-minute grace period", () => {
    expect(DEFAULT_CONFIG.max_personas_reserva).toBe(4);
    expect(DEFAULT_CONFIG.tolerancia_min).toBe(15);
  });

  it("WhatsApp: E.164 without +, Argentina by default; invalid stays empty", () => {
    for (const value of ["+54 9 2962 12-3456", "2962 15-123456", "+5492962123456"])
      expect(buildConfig([{ clave: "whatsapp", valor: value }]).whatsapp, value).toBe("5492962123456");
    expect(buildConfig([{ clave: "whatsapp", valor: "123" }]).whatsapp).toBe("");
  });

  it("Instagram: user, @user or URL with or without scheme and www.", () => {
    for (const value of ["elmuro", "@elmuro", "instagram.com/elmuro", "www.instagram.com/elmuro/", "https://www.instagram.com/elmuro?hl=es"])
      expect(buildConfig([{ clave: "instagram", valor: value }]).instagram, value).toBe("https://instagram.com/elmuro");
    expect(buildConfig([{ clave: "instagram", valor: "no es un usuario" }]).instagram).toBe("");
  });

  it("mail_restaurante: a plausible mail, else empty (the same rule as the panel's Ajustes)", () => {
    expect(buildConfig([{ clave: "mail_restaurante", valor: " hola@elmuro.com " }]).mail_restaurante).toBe("hola@elmuro.com");
    expect(buildConfig([{ clave: "mail_restaurante", valor: "hola elmuro" }]).mail_restaurante).toBe("");
  });

  it("normalizes WhatsApp, Instagram and panel emails", () => {
    const c = buildConfig([
      { clave: "whatsapp", valor: "+54 9 2962 12-3456" },
      { clave: "instagram", valor: "@elmuro" },
      { clave: "panel_emails", valor: "A@x.com, b@X.com" },
      { clave: "carta_emails", valor: "Duena@ElMuro.com;  otra@x.com" },
    ]);
    expect(c.whatsapp).toBe("5492962123456");
    expect(c.instagram).toBe("https://instagram.com/elmuro");
    expect(c.panel_emails).toEqual(["a@x.com", "b@x.com"]);
    expect(c.carta_emails).toEqual(["duena@elmuro.com", "otra@x.com"]);
  });

  it("if the spreadsheet does not respond, uses defaults", async () => {
    const r = await getConfig({ readConfig: async () => fail("service_unavailable" as const) });
    expect(r).toEqual({ config: DEFAULT_CONFIG, available: false });
  });
});
