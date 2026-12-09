// The container builds Resend with MAIL_REDIRECT in preview and without redirection in production (AD-12).
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ mailerResend: vi.fn(() => ({ send: vi.fn() })), upstashLock: vi.fn(() => ({})) }));
vi.mock("@/adapters/mail/resend", () => ({ mailerResend: mocks.mailerResend }));
vi.mock("@/adapters/lock/upstash", () => ({ upstashLock: mocks.upstashLock }));
vi.mock("@/adapters/sheets", () => ({ menuRepo: {}, menuWriter: {}, textsRepo: {}, textsWriter: {}, settingsWriter: {}, configRepo: {}, schedulesRepo: {}, bookingsRepo: {} }));

const sheets = {
  DATA_SOURCE: "sheets",
  GOOGLE_SHEET_ID: "x",
  GOOGLE_SERVICE_ACCOUNT_EMAIL: "a@b.iam.gserviceaccount.com",
  GOOGLE_PRIVATE_KEY: "k",
  UPSTASH_REDIS_REST_URL: "https://x.upstash.io",
  UPSTASH_REDIS_REST_TOKEN: "t",
  RESEND_API_KEY: "re_x",
  MAIL_FROM: "El Muro <reservas@elmuro.test>",
  MAIL_REDIRECT: "lenga@example.com",
  RESERVAS_SECRET: "s".repeat(32),
  PANEL_SECRET: "p".repeat(32),
  GOOGLE_OAUTH_CLIENT_ID: "id",
  GOOGLE_OAUTH_CLIENT_SECRET: "secret",
};

async function bookingDeps(environment: Record<string, string>) {
  vi.resetModules();
  vi.doMock("./env", async (original) => {
    const real = await original<typeof import("./env")>();
    return { ...real, env: () => real.readEnv(environment) };
  });
  const { getBookingDeps } = await import("./container");
  return getBookingDeps();
}

beforeEach(() => mocks.mailerResend.mockClear());

describe("getBookingDeps", () => {
  it("preview: emails go to MAIL_REDIRECT and the lock carries the preview prefix", async () => {
    const d = await bookingDeps({ ...sheets, VERCEL_ENV: "preview" });
    expect(mocks.mailerResend).toHaveBeenCalledWith({ apiKey: "re_x", from: "El Muro <reservas@elmuro.test>", redirectTo: "lenga@example.com" });
    expect(d?.environment).toBe("preview");
  });

  it("production: no redirection", async () => {
    const d = await bookingDeps({ ...sheets, VERCEL_ENV: "production" });
    expect(mocks.mailerResend).toHaveBeenCalledWith(expect.objectContaining({ redirectTo: undefined }));
    expect(d?.environment).toBe("production");
  });

  it("preview without MAIL_REDIRECT: takes no bookings (null), never emails the customer", async () => {
    const noRedirect = Object.fromEntries(Object.entries(sheets).filter(([k]) => k !== "MAIL_REDIRECT"));
    expect(await bookingDeps({ ...noRedirect, VERCEL_ENV: "preview" })).toBeNull();
    expect(mocks.mailerResend).not.toHaveBeenCalled();
  });
});

describe("getTranslator", () => {
  async function translator(environment: Record<string, string>) {
    vi.resetModules();
    vi.doMock("./env", async (original) => {
      const real = await original<typeof import("./env")>();
      return { ...real, env: () => real.readEnv(environment) };
    });
    vi.doMock("@/adapters/translate/claude", () => ({ claudeTranslator: (key: string) => ({ kind: "claude", key, translate: vi.fn() }) }));
    const { getTranslator } = await import("./container");
    return getTranslator();
  }

  it("no ANTHROPIC_API_KEY: null (no button), also with DATA_SOURCE=local", async () => {
    expect(await translator(sheets)).toBeNull();
    expect(await translator({ DATA_SOURCE: "local" })).toBeNull();
  });

  it("with the key: the Claude adapter", async () => {
    expect(await translator({ ...sheets, ANTHROPIC_API_KEY: "sk-ant-x" })).toMatchObject({ kind: "claude", key: "sk-ant-x" });
  });

  it("local-fake on a development machine: the fake translator, which never calls the API", async () => {
    const t = await translator({ DATA_SOURCE: "local", ANTHROPIC_API_KEY: "local-fake" });
    expect(t).not.toHaveProperty("kind");
    expect(await t!.translate({ fields: [{ column: "nombre", es: "Locro", max: 80, rules: [], targets: ["en", "fr"] }], targets: ["en", "fr"] })).toEqual({
      ok: true,
      data: { nombre_en: "EN · Locro", nombre_fr: "FR · Locro" },
    });
  });

  it("local-fake on a host (Vercel): null (no button), never the real adapter with a fake key", async () => {
    expect(await translator({ DATA_SOURCE: "local", VERCEL: "1", ANTHROPIC_API_KEY: "local-fake" })).toBeNull();
    expect(await translator({ ...sheets, ANTHROPIC_API_KEY: "local-fake" })).toBeNull();
  });

  it("an adapter that fails to load: null, and not cached (the next call tries again)", async () => {
    vi.resetModules();
    vi.doMock("./env", async (original) => {
      const real = await original<typeof import("./env")>();
      return { ...real, env: () => real.readEnv({ ...sheets, ANTHROPIC_API_KEY: "sk-ant-x" }) };
    });
    let fail = true;
    vi.doMock("@/adapters/translate/claude", () => ({
      claudeTranslator: (key: string) => {
        if (fail) throw new Error("boom");
        return { kind: "claude", key, translate: vi.fn() };
      },
    }));
    const { getTranslator } = await import("./container");
    expect(await getTranslator()).toBeNull();
    fail = false;
    expect(await getTranslator()).toMatchObject({ kind: "claude" });
  });
});
