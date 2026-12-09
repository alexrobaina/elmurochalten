// Ajustes server actions (AD-21, part 3b): session, panel allowlist and carta_emails on every request (the same
// permission as Carta and Textos), validation, and the tab's tag expired after a write. DATA_SOURCE=local: in-memory
// Horarios, Mesas and Config and lock.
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
  const count =
    <A extends unknown[], R>(f: (...a: A) => R) =>
    (...a: A) => (status.writes++, f(...a));
  const w = local.settingsWriter;
  const settingsWriter = {
    ...w,
    updateSchedules: count(w.updateSchedules),
    addSchedule: count(w.addSchedule),
    deleteSchedule: count(w.deleteSchedule),
    updateTables: count(w.updateTables),
    addTable: count(w.addTable),
    upsertConfig: count(w.upsertConfig),
  };
  // Access comes from these two lists; the rest of Config from the local tab.
  const config = {
    readConfig: async () => {
      if (status.configDown) return fail("service_unavailable" as const);
      const r = await local.configRepo.readConfig();
      return ok([...(r.ok ? r.data : []).filter((x) => !x.clave.endsWith("_emails")), { clave: "panel_emails", valor: status.panel }, { clave: "carta_emails", valor: status.carta }]);
    },
  };
  const lock = { lock: memoryLock(), environment: "test", lockWaitMs: 100 };
  return {
    getRepos: async () => ({ config, settingsWriter, menu: local.menuRepo, schedules: local.schedulesRepo, bookings: local.bookingsRepo }),
    getLock: async () => lock,
    getPhotoStore: async () => null,
    getBookingDeps: async () => null,
  };
});

const { saveScheduleAction, addScheduleAction, deleteScheduleAction, saveTableAction, moveTableAction, saveConfigAction } = await import("./actions");
const { signSession, newSession } = await import("@/features/panel/session");
const { resetLocal, localSheet } = await import("@/adapters/local");

const signIn = (email: string) => status.cookies.set("panel_sesion", signSession(newSession(email, Date.now()), "p".repeat(32)));
const sat20 = { weekday: 6, time: "20:00" };
const table2 = { nombre: "", min_personas: 4, max_personas: 4, activo: true, web: true, compartida: false, foto: "" };

beforeEach(() => {
  resetLocal();
  status.cookies.clear();
  status.carta = "virginia@elmuro.test";
  status.writes = 0;
  status.configDown = false;
  cache.updateTag.mockClear();
  cache.refresh.mockClear();
});

describe("ajustes actions · permissions", () => {
  it("no session: session_expired and no write", async () => {
    expect(await saveScheduleAction(sat20, { activo: false }, { activo: true })).toEqual({ ok: false, error: "session_expired" });
    expect(status.writes).toBe(0);
  });

  it("in panel_emails but not in carta_emails: no_access on every action, nothing written", async () => {
    signIn("mozo@elmuro.test");
    const results = await Promise.all([
      saveScheduleAction(sat20, { activo: false }, { activo: true }),
      addScheduleAction({ dia_semana: "1", hora: "21:00", activo: true }),
      deleteScheduleAction(sat20),
      saveTableAction("2", { ...table2, nombre: "x" }, table2),
      moveTableAction("2", "up"),
      saveConfigAction("bookings", { max_personas_reserva: 4, tolerancia_min: 20, dias_reserva_max: 30, minutos_anticipacion_min: 120 }, { max_personas_reserva: 4, tolerancia_min: 15, dias_reserva_max: 30, minutos_anticipacion_min: 120 }),
    ]);
    for (const r of results) expect(r).toEqual({ ok: false, error: "no_access" });
    expect(status.writes).toBe(0);
  });

  it("Config down: service_unavailable (error band), never no_access", async () => {
    signIn("virginia@elmuro.test");
    status.configDown = true;
    expect(await saveScheduleAction(sat20, { activo: false }, { activo: true })).toEqual({ ok: false, error: "service_unavailable" });
    expect(status.writes).toBe(0);
  });
});

describe("ajustes actions · writes", () => {
  it("a time off: writes and expires only sheet:schedules", async () => {
    signIn("virginia@elmuro.test");
    expect(await saveScheduleAction(sat20, { activo: false }, { activo: true })).toEqual({ ok: true, data: { changed: ["activo"] } });
    expect(cache.updateTag.mock.calls).toEqual([["sheet:schedules"]]);
    expect(cache.refresh).toHaveBeenCalled();
  });

  it("a repeated time: invalid_data with duplicate, nothing written or expired", async () => {
    signIn("virginia@elmuro.test");
    expect(await addScheduleAction({ dia_semana: "1", hora: "20:00", activo: true })).toEqual({ ok: false, error: "invalid_data", detail: { fields: ["hora"], reason: "duplicate" } });
    expect(status.writes).toBe(0);
    expect(cache.updateTag).not.toHaveBeenCalled();
  });

  it("a table: writes and expires sheet:tables; invalid rules never reach the editor", async () => {
    signIn("virginia@elmuro.test");
    expect(await saveTableAction("2", { ...table2, nombre: "Ventana" }, table2)).toEqual({ ok: true, data: { id: "2", changed: ["nombre"] } });
    expect(cache.updateTag.mock.calls).toEqual([["sheet:tables"]]);
    expect(await saveTableAction("2", { ...table2, min_personas: 4, max_personas: 2 }, table2)).toEqual({ ok: false, error: "invalid_data", detail: { fields: ["max_personas"] } });
    expect(await saveTableAction(null, { ...table2, id: "7" })).toEqual({ ok: false, error: "invalid_data", detail: { fields: ["id"], reason: "duplicate" } });
    expect(status.writes).toBe(1);
  });

  it("Config: writes and expires sheet:config; the signature dish must be a menu dish", async () => {
    signIn("virginia@elmuro.test");
    const base = { max_personas_reserva: 4, tolerancia_min: 15, dias_reserva_max: 30, minutos_anticipacion_min: 120 };
    expect(await saveConfigAction("bookings", { ...base, tolerancia_min: "20" }, base)).toEqual({ ok: true, data: { changed: ["tolerancia_min"] } });
    expect(cache.updateTag.mock.calls).toEqual([["sheet:config"]]);
    expect(localSheet("Config").find((r) => r[0] === "tolerancia_min")?.[1]).toBe(20);
    expect(await saveConfigAction("featured", { plato_destacado: "no-existe" }, { plato_destacado: "cordero-patagonico" })).toMatchObject({ ok: false, error: "invalid_data" });
    expect(await saveConfigAction("featured", { plato_destacado: "locro" }, { plato_destacado: "cordero-patagonico" })).toEqual({ ok: true, data: { changed: ["plato_destacado"] } });
  });

  it("malformed input: invalid_data, nothing written", async () => {
    signIn("virginia@elmuro.test");
    expect(await saveScheduleAction({ weekday: 9, time: "20:00" }, { activo: false }, { activo: true })).toEqual({ ok: false, error: "invalid_data" });
    expect(await saveScheduleAction(sat20, { activo: "no" } as never, { activo: true })).toMatchObject({ ok: false, error: "invalid_data" });
    expect(await saveTableAction("x".repeat(65), table2, table2)).toEqual({ ok: false, error: "invalid_data" });
    expect(await saveTableAction(null, { ...table2, id: "1,2" })).toMatchObject({ ok: false, error: "invalid_data", detail: { fields: ["id"] } });
    expect(await saveTableAction("2", table2, null as never)).toEqual({ ok: false, error: "invalid_data" });
    expect(await saveConfigAction("panel", {}, {})).toEqual({ ok: false, error: "invalid_data" });
    expect(await moveTableAction("2", "left" as never)).toEqual({ ok: false, error: "invalid_data" });
    expect(status.writes).toBe(0);
  });
});
