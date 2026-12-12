// Textos server action (AD-21, part 2): session, panel allowlist and carta_emails on every request (the same permission as
// Carta), validation (editable key, placeholders) and `sheet:texts` expired after a write. DATA_SOURCE=local: in-memory
// Textos tab and lock.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fail, ok } from "@/lib/result";

const status = vi.hoisted(() => {
  process.env.PANEL_SECRET = "p".repeat(32);
  return { cookies: new Map<string, string>(), panel: "virginia@elmuro.test, mozo@elmuro.test", carta: "virginia@elmuro.test", writes: 0, configDown: false };
});

const cache = vi.hoisted(() => ({ updateTag: vi.fn(), refresh: vi.fn() }));
vi.mock("next/cache", () => ({ updateTag: cache.updateTag, refresh: cache.refresh, cacheTag: () => {}, cacheLife: () => {} }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (n: string) => (status.cookies.has(n) ? { name: n, value: status.cookies.get(n) } : undefined),
    set: (n: string, v: string) => void status.cookies.set(n, v),
  }),
}));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), connection: async () => {} }));

vi.mock("@/lib/container", async () => {
  const local = await import("@/adapters/local");
  const { memoryLock } = await import("@/adapters/lock/memory");
  const textsWriter = { ...local.textsWriter, upsertRows: ((...a) => (status.writes++, local.textsWriter.upsertRows(...a))) as typeof local.textsWriter.upsertRows };
  const config = {
    readConfig: async () =>
      status.configDown
        ? fail("service_unavailable" as const)
        : ok([
            { clave: "panel_emails", valor: status.panel },
            { clave: "carta_emails", valor: status.carta },
          ]),
  };
  const lock = { lock: memoryLock(), environment: "test", lockWaitMs: 100 };
  return {
    getRepos: async () => ({ config, texts: local.textsRepo, textsWriter, menu: local.menuRepo, menuWriter: local.menuWriter, schedules: local.schedulesRepo, bookings: local.bookingsRepo }),
    getLock: async () => lock,
    getPhotoStore: async () => null,
    getBookingDeps: async () => null,
  };
});

const { saveTextAction } = await import("./actions");
const { signSession, newSession } = await import("@/features/panel/session");
const { resetLocal, localSheet } = await import("@/adapters/local");

const signIn = (email: string) => status.cookies.set("panel_sesion", signSession(newSession(email, Date.now()), "p".repeat(32)));
const values = (es = "", en = "", fr = "") => ({ texto_es: es, texto_en: en, texto_fr: fr });

beforeEach(() => {
  resetLocal();
  status.cookies.clear();
  status.carta = "virginia@elmuro.test";
  status.writes = 0;
  status.configDown = false;
  cache.updateTag.mockClear();
  cache.refresh.mockClear();
});

describe("textos action", () => {
  it("no session: session_expired and no write", async () => {
    expect(await saveTextAction("h.lede", values("Nueva"), values())).toEqual({ ok: false, error: "session_expired" });
    expect(status.writes).toBe(0);
  });

  it("in panel_emails but not in carta_emails: no_access and no write", async () => {
    signIn("mozo@elmuro.test");
    expect(await saveTextAction("h.lede", values("Nueva"), values())).toEqual({ ok: false, error: "no_access" });
    expect(status.writes).toBe(0);
  });

  it("carta_emails: writes and expires sheet:texts (the three locales on the next load)", async () => {
    signIn("virginia@elmuro.test");
    expect(await saveTextAction("h.lede", values("Nueva bajada"), values())).toEqual({ ok: true, data: { key: "h.lede", changed: ["texto_es"] } });
    expect(localSheet("Textos")[1]).toEqual(["h.lede", "Nueva bajada", "", "", "", "", "", "", ""]);
    expect(cache.updateTag).toHaveBeenCalledWith("sheet:texts");
    expect(cache.updateTag).not.toHaveBeenCalledWith("sheet:menu");
    expect(cache.refresh).toHaveBeenCalled();
  });

  it("m.title with a placeholder it doesn't have: invalid_data with the field, nothing written", async () => {
    signIn("virginia@elmuro.test");
    expect(await saveTextAction("m.title", values("Hace {anios} que cocinamos."), values())).toEqual({
      ok: false,
      error: "invalid_data",
      detail: { fields: ["texto_es"] },
    });
    expect(status.writes).toBe(0);
  });

  it("keys outside the editable list and malformed input: invalid_data", async () => {
    signIn("virginia@elmuro.test");
    for (const key of ["w.grupo", "meta.title", "wa.reserva", "h.aria", "nope"]) expect(await saveTextAction(key, values("x"), values())).toEqual({ ok: false, error: "invalid_data" });
    expect(await saveTextAction(3 as never, values("x"), values())).toEqual({ ok: false, error: "invalid_data" });
    expect(await saveTextAction("h.lede", values("x"), null as never)).toEqual({ ok: false, error: "invalid_data" });
    expect(await saveTextAction("h.lede", { texto_es: ["x"] } as never, values())).toMatchObject({ ok: false, error: "invalid_data" });
    expect(status.writes).toBe(0);
  });

  it("no Textos tab: service_unavailable, nothing written", async () => {
    signIn("virginia@elmuro.test");
    resetLocal({ Textos: null });
    expect(await saveTextAction("h.lede", values("Nueva"), values())).toEqual({ ok: false, error: "service_unavailable" });
    expect(status.writes).toBe(0);
    expect(cache.updateTag).not.toHaveBeenCalled();
  });

  it("Config down: service_unavailable (error band), never no_access", async () => {
    signIn("virginia@elmuro.test");
    status.configDown = true;
    expect(await saveTextAction("h.lede", values("Nueva"), values())).toEqual({ ok: false, error: "service_unavailable" });
    expect(status.writes).toBe(0);
  });
});
