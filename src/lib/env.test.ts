import { describe, expect, it } from "vitest";
import { entorno, esLocalSinHost, faltanParaReservar, leerEnv, mailsAdmin } from "./env";

const PANEL = { PANEL_SECRET: "p".repeat(32), GOOGLE_OAUTH_CLIENT_ID: "id.apps.googleusercontent.com", GOOGLE_OAUTH_CLIENT_SECRET: "secreto" };

describe("env", () => {
  it("local por defecto", () => expect(leerEnv({}).DATA_SOURCE).toBe("local"));
  it("sheets exige las credenciales", () => {
    expect(() => leerEnv({ DATA_SOURCE: "sheets" })).toThrow(/GOOGLE_SHEET_ID/);
    const e = leerEnv({ DATA_SOURCE: "sheets", GOOGLE_SHEET_ID: "x", GOOGLE_SERVICE_ACCOUNT_EMAIL: "a@b.iam.gserviceaccount.com", GOOGLE_PRIVATE_KEY: "a\\nb", ...PANEL });
    expect(e.GOOGLE_PRIVATE_KEY).toBe("a\nb");
  });
  it("producción usa siempre sheets", () => {
    expect(() => leerEnv({ VERCEL_ENV: "production", DATA_SOURCE: "local" })).toThrow(/producción/);
  });
  it("reservas con la planilla real: Upstash, Resend, remitente y secreto; MAIL_REDIRECT fuera de producción", () => {
    expect(faltanParaReservar(leerEnv({}))).toEqual([]);
    const sheets = { DATA_SOURCE: "sheets", GOOGLE_SHEET_ID: "x", GOOGLE_SERVICE_ACCOUNT_EMAIL: "a@b.iam.gserviceaccount.com", GOOGLE_PRIVATE_KEY: "k", ...PANEL };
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
  it("panel con la planilla real: exige PANEL_SECRET y el cliente OAuth de Google", () => {
    const base = { DATA_SOURCE: "sheets", GOOGLE_SHEET_ID: "x", GOOGLE_SERVICE_ACCOUNT_EMAIL: "a@b.iam.gserviceaccount.com", GOOGLE_PRIVATE_KEY: "k" };
    expect(() => leerEnv(base)).toThrow(/PANEL_SECRET.*GOOGLE_OAUTH_CLIENT_ID.*GOOGLE_OAUTH_CLIENT_SECRET/);
    expect(() => leerEnv({ ...base, ...PANEL, PANEL_SECRET: "corto" })).toThrow(/PANEL_SECRET/);
    expect(leerEnv({ ...base, ...PANEL }).PANEL_SECRET).toHaveLength(32);
  });
  it("esLocalSinHost: solo DATA_SOURCE=local y sin Vercel, Netlify ni Cloudflare Pages", () => {
    expect(esLocalSinHost(leerEnv({}))).toBe(true);
    for (const host of ["VERCEL", "NETLIFY", "CF_PAGES"]) expect(esLocalSinHost(leerEnv({ [host]: "1" }))).toBe(false);
    expect(esLocalSinHost(leerEnv({ DATA_SOURCE: "sheets", GOOGLE_SHEET_ID: "x", GOOGLE_SERVICE_ACCOUNT_EMAIL: "a@b.iam.gserviceaccount.com", GOOGLE_PRIVATE_KEY: "k", ...PANEL }))).toBe(false);
  });
  it("mails de admin en minúsculas", () => {
    expect(mailsAdmin(leerEnv({ PANEL_EMAILS_ADMIN: "Hola@Lenga.Studio, otro@x.com" }))).toEqual(["hola@lenga.studio", "otro@x.com"]);
    expect(mailsAdmin(leerEnv({}))).toEqual([]);
  });
});
