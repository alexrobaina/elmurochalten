import { describe, expect, it } from "vitest";
import { environment, isLocalDevMachine, missingForBookings, readEnv, adminEmails } from "./env";

const PANEL = { PANEL_SECRET: "p".repeat(32), GOOGLE_OAUTH_CLIENT_ID: "id.apps.googleusercontent.com", GOOGLE_OAUTH_CLIENT_SECRET: "secret" };

describe("env", () => {
  it("local by default", () => expect(readEnv({}).DATA_SOURCE).toBe("local"));
  it("sheets requires the credentials", () => {
    expect(() => readEnv({ DATA_SOURCE: "sheets" })).toThrow(/GOOGLE_SHEET_ID/);
    const e = readEnv({ DATA_SOURCE: "sheets", GOOGLE_SHEET_ID: "x", GOOGLE_SERVICE_ACCOUNT_EMAIL: "a@b.iam.gserviceaccount.com", GOOGLE_PRIVATE_KEY: "a\\nb", ...PANEL });
    expect(e.GOOGLE_PRIVATE_KEY).toBe("a\nb");
  });
  it("production without the spreadsheet builds, but with online booking off", () => {
    const e = readEnv({ VERCEL_ENV: "production", VERCEL: "1", DATA_SOURCE: "local" });
    expect(e.DATA_SOURCE).toBe("local");
    expect(missingForBookings(e)).toEqual(["DATA_SOURCE=sheets"]);
    expect(isLocalDevMachine(e)).toBe(false);
    expect(missingForBookings(readEnv({ VERCEL_ENV: "preview", VERCEL: "1", DATA_SOURCE: "local" }))).toEqual([]);
  });
  it("bookings with the real spreadsheet: Upstash, Resend, sender and secret; MAIL_REDIRECT outside production", () => {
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
    expect(() => readEnv({ RESERVAS_SECRET: "short" })).toThrow(/RESERVAS_SECRET/);
  });
  it("panel with the real spreadsheet: requires PANEL_SECRET and the Google OAuth client", () => {
    const base = { DATA_SOURCE: "sheets", GOOGLE_SHEET_ID: "x", GOOGLE_SERVICE_ACCOUNT_EMAIL: "a@b.iam.gserviceaccount.com", GOOGLE_PRIVATE_KEY: "k" };
    expect(() => readEnv(base)).toThrow(/PANEL_SECRET.*GOOGLE_OAUTH_CLIENT_ID.*GOOGLE_OAUTH_CLIENT_SECRET/);
    expect(() => readEnv({ ...base, ...PANEL, PANEL_SECRET: "short" })).toThrow(/PANEL_SECRET/);
    expect(readEnv({ ...base, ...PANEL }).PANEL_SECRET).toHaveLength(32);
  });
  it("isLocalDevMachine: only DATA_SOURCE=local and no Vercel, Netlify or Cloudflare Pages", () => {
    expect(isLocalDevMachine(readEnv({}))).toBe(true);
    for (const host of ["VERCEL", "NETLIFY", "CF_PAGES"]) expect(isLocalDevMachine(readEnv({ [host]: "1" }))).toBe(false);
    expect(isLocalDevMachine(readEnv({ DATA_SOURCE: "sheets", GOOGLE_SHEET_ID: "x", GOOGLE_SERVICE_ACCOUNT_EMAIL: "a@b.iam.gserviceaccount.com", GOOGLE_PRIVATE_KEY: "k", ...PANEL }))).toBe(false);
  });
  it("admin emails in lowercase", () => {
    expect(adminEmails(readEnv({ PANEL_EMAILS_ADMIN: "Hola@Lenga.Studio, otro@x.com" }))).toEqual(["hola@lenga.studio", "otro@x.com"]);
    expect(adminEmails(readEnv({}))).toEqual([]);
  });
});
