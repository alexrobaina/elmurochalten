import { describe, expect, it } from "vitest";
import { leerEnv } from "./env";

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
});
