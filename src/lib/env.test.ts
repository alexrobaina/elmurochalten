import { describe, expect, it } from "vitest";
import { environment, isLocalDevMachine, missingForBookings, readEnv, adminEmails } from "./env";

const PANEL = { PANEL_SECRET: "p".repeat(32), GOOGLE_OAUTH_CLIENT_ID: "id.apps.googleusercontent.com", GOOGLE_OAUTH_CLIENT_SECRET: "secreto" };

describe("env", () => {
  it("local por defecto", () => expect(readEnv({}).DATA_SOURCE).toBe("local"));
  it("sheets exige las credenciales", () => {
    expect(() => readEnv({ DATA_SOURCE: "sheets" })).toThrow(/GOOGLE_SHEET_ID/);
    const e = readEnv({ DATA_SOURCE: "sheets", GOOGLE_SHEET_ID: "x", GOOGLE_SERVICE_ACCOUNT_EMAIL: "a@b.iam.gserviceaccount.com", GOOGLE_PRIVATE_KEY: "a\\nb", ...PANEL });
    expect(e.GOOGLE_PRIVATE_KEY).toBe("a\nb");
  });
  it("producción usa siempre sheets", () => {
    expect(() => readEnv({ VERCEL_ENV: "production", DATA_SOURCE: "local" })).toThrow(/producción/);
  });
  it("reservas con la planilla real: Upstash, Resend, remitente y secreto; MAIL_REDIRECT fuera de producción", () => {
    expect(missingForBookings(readEnv({}))).toEqual([]);
    const sheets = { DATA_SOURCE: "sheets", GOOGLE_SHEET_ID: "x", GOOGLE_SERVICE_ACCOUNT_EMAIL: "a@b.iam.gserviceaccount.com", GOOGLE_PRIVATE_KEY: "k", ...PANEL };
    expect(missingForBookings(readEnv({ ...sheets, VERCEL_ENV: "preview" }))).toEqual([
      "UPSTASH_REDIS_REST_URL",
      "UPSTASH_REDIS_REST_TOKEN",
      "RESEND_API_KEY",
      "MAIL_FROM",
      "RESERVAS_SECRET",
      "MAIL_REDIRECT",
    ]);
    const full = {
      ...sheets,
      VERCEL_ENV: "production",
      UPSTASH_REDIS_REST_URL: "https://x.upstash.io",
      UPSTASH_REDIS_REST_TOKEN: "t",
      RESEND_API_KEY: "re_x",
      MAIL_FROM: "El Muro <reservas@elmuro.test>",
      RESERVAS_SECRET: "s".repeat(32),
    };
    expect(missingForBookings(readEnv(full))).toEqual([]);
    expect(environment(readEnv(full))).toBe("production");
    expect(environment(readEnv({}))).toBe("local");
    expect(() => readEnv({ RESERVAS_SECRET: "corto" })).toThrow(/RESERVAS_SECRET/);
  });
  it("panel con la planilla real: exige PANEL_SECRET y el cliente OAuth de Google", () => {
    const base = { DATA_SOURCE: "sheets", GOOGLE_SHEET_ID: "x", GOOGLE_SERVICE_ACCOUNT_EMAIL: "a@b.iam.gserviceaccount.com", GOOGLE_PRIVATE_KEY: "k" };
    expect(() => readEnv(base)).toThrow(/PANEL_SECRET.*GOOGLE_OAUTH_CLIENT_ID.*GOOGLE_OAUTH_CLIENT_SECRET/);
    expect(() => readEnv({ ...base, ...PANEL, PANEL_SECRET: "corto" })).toThrow(/PANEL_SECRET/);
    expect(readEnv({ ...base, ...PANEL }).PANEL_SECRET).toHaveLength(32);
  });
  it("esLocalSinHost: solo DATA_SOURCE=local y sin Vercel, Netlify ni Cloudflare Pages", () => {
    expect(isLocalDevMachine(readEnv({}))).toBe(true);
    for (const host of ["VERCEL", "NETLIFY", "CF_PAGES"]) expect(isLocalDevMachine(readEnv({ [host]: "1" }))).toBe(false);
    expect(isLocalDevMachine(readEnv({ DATA_SOURCE: "sheets", GOOGLE_SHEET_ID: "x", GOOGLE_SERVICE_ACCOUNT_EMAIL: "a@b.iam.gserviceaccount.com", GOOGLE_PRIVATE_KEY: "k", ...PANEL }))).toBe(false);
  });
  it("mails de admin en minúsculas", () => {
    expect(adminEmails(readEnv({ PANEL_EMAILS_ADMIN: "Hola@Lenga.Studio, otro@x.com" }))).toEqual(["hola@lenga.studio", "otro@x.com"]);
    expect(adminEmails(readEnv({}))).toEqual([]);
  });
});
