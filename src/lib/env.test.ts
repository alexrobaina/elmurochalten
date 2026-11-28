import { describe, expect, it } from "vitest";
import { entorno, faltanParaReservar, leerEnv } from "./env";

describe("env", () => {
  it("local por defecto", () => expect(leerEnv({}).DATA_SOURCE).toBe("local"));
  it("sheets exige las credenciales", () => {
    expect(() => leerEnv({ DATA_SOURCE: "sheets" })).toThrow(/GOOGLE_SHEET_ID/);
    const e = leerEnv({ DATA_SOURCE: "sheets", GOOGLE_SHEET_ID: "x", GOOGLE_SERVICE_ACCOUNT_EMAIL: "a@b.iam.gserviceaccount.com", GOOGLE_PRIVATE_KEY: "a\\nb" });
    expect(e.GOOGLE_PRIVATE_KEY).toBe("a\nb");
  });
  it("producción usa siempre sheets", () => {
    expect(() => leerEnv({ VERCEL_ENV: "production", DATA_SOURCE: "local" })).toThrow(/producción/);
  });
  it("reservas con la planilla real: Upstash, Resend, remitente y secreto; MAIL_REDIRECT fuera de producción", () => {
    expect(faltanParaReservar(leerEnv({}))).toEqual([]);
    const sheets = { DATA_SOURCE: "sheets", GOOGLE_SHEET_ID: "x", GOOGLE_SERVICE_ACCOUNT_EMAIL: "a@b.iam.gserviceaccount.com", GOOGLE_PRIVATE_KEY: "k" };
    expect(faltanParaReservar(leerEnv({ ...sheets, VERCEL_ENV: "preview" }))).toEqual([
      "UPSTASH_REDIS_REST_URL",
      "UPSTASH_REDIS_REST_TOKEN",
      "RESEND_API_KEY",
      "MAIL_FROM",
      "RESERVAS_SECRET",
      "MAIL_REDIRECT",
    ]);
    const completo = {
      ...sheets,
      VERCEL_ENV: "production",
      UPSTASH_REDIS_REST_URL: "https://x.upstash.io",
      UPSTASH_REDIS_REST_TOKEN: "t",
      RESEND_API_KEY: "re_x",
      MAIL_FROM: "El Muro <reservas@elmuro.test>",
      RESERVAS_SECRET: "s".repeat(32),
    };
    expect(faltanParaReservar(leerEnv(completo))).toEqual([]);
    expect(entorno(leerEnv(completo))).toBe("production");
    expect(entorno(leerEnv({}))).toBe("local");
    expect(() => leerEnv({ RESERVAS_SECRET: "corto" })).toThrow(/RESERVAS_SECRET/);
  });
});
