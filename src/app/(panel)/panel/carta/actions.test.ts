// Carta server actions (AD-21): session, panel allowlist and carta_emails on every request, zod on the input, and
// `sheet:menu` + `sheet:sections` expired after a write. DATA_SOURCE=local: in-memory menu and lock.
import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fail, ok } from "@/lib/result";

const status = vi.hoisted(() => {
  process.env.PANEL_SECRET = "p".repeat(32);
  return { cookies: new Map<string, string>(), panel: "virginia@elmuro.test, mozo@elmuro.test", carta: "virginia@elmuro.test", writes: 0, storeDown: false, uploads: 0, configDown: false, removed: [] as string[] };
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
  const count = <F extends (...a: never[]) => Promise<unknown>>(f: F) => ((...a: Parameters<F>) => (status.writes++, f(...a))) as F;
  const menuWriter = {
    ...local.menuWriter,
    addRow: count(local.menuWriter.addRow),
    updateRows: count(local.menuWriter.updateRows),
    deleteRow: count(local.menuWriter.deleteRow),
  };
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
  const photos = {
    async put(files: { path: string }[]) {
      if (status.storeDown) throw new Error("blob down");
      status.uploads++;
      return Object.fromEntries(files.map((f) => [f.path, `https://abc123xyz.public.blob.vercel-storage.com/${f.path}`]));
    },
    async remove(urls: string[]) {
      status.removed.push(...urls);
    },
  };
  return {
    getRepos: async () => ({ ...local, config, menu: local.menuRepo, menuWriter, schedules: local.schedulesRepo, bookings: local.bookingsRepo }),
    getLock: async () => lock,
    getPhotoStore: async () => photos,
    getBookingDeps: async () => null,
  };
});

const { saveMenuItemAction, moveMenuItemAction, deleteMenuItemAction, uploadDishPhotoAction } = await import("./actions");
const { signSession, newSession } = await import("@/features/panel/session");
const { resetLocal, menuRepo } = await import("@/adapters/local");
const { dishValues } = await import("@/features/menu/editor");

const signIn = (email: string) => status.cookies.set("panel_sesion", signSession(newSession(email, Date.now()), "p".repeat(32)));
const locro = async () => {
  const r = await menuRepo.readMenu();
  if (!r.ok) throw new Error("no menu");
  return r.data.dishes.find((d) => d.id === "locro")!;
};
const photoForm = async (dishId = "locro") => {
  const f = new FormData();
  f.set("dishId", dishId);
  const jpeg = await sharp({ create: { width: 1600, height: 1200, channels: 3, background: "#b47850" } }).jpeg().toBuffer();
  f.set("photo", new Blob([new Uint8Array(jpeg)], { type: "image/jpeg" }), "foto.jpg");
  return f;
};

beforeEach(() => {
  resetLocal();
  status.cookies.clear();
  status.carta = "virginia@elmuro.test";
  status.writes = 0;
  status.storeDown = false;
  status.uploads = 0;
  status.configDown = false;
  status.removed = [];
  cache.updateTag.mockClear();
  cache.refresh.mockClear();
});

describe("carta actions", () => {
  it("no session: session_expired and no write", async () => {
    const values = dishValues(await locro());
    expect(await saveMenuItemAction("dish", "locro", { ...values, precio: 1 }, values)).toEqual({ ok: false, error: "session_expired" });
    expect(await moveMenuItemAction("dish", "locro", "up")).toEqual({ ok: false, error: "session_expired" });
    expect(await deleteMenuItemAction("dish", "locro")).toEqual({ ok: false, error: "session_expired" });
    expect(await uploadDishPhotoAction(await photoForm())).toEqual({ ok: false, error: "session_expired" });
    expect(status.writes).toBe(0);
  });

  it("in panel_emails but not in carta_emails: no_access, no write and no upload", async () => {
    signIn("mozo@elmuro.test");
    const values = dishValues(await locro());
    expect(await saveMenuItemAction("dish", "locro", { ...values, precio: 1 }, values)).toEqual({ ok: false, error: "no_access" });
    expect(await moveMenuItemAction("dish", "locro", "up")).toEqual({ ok: false, error: "no_access" });
    expect(await deleteMenuItemAction("dish", "locro")).toEqual({ ok: false, error: "no_access" });
    expect(await uploadDishPhotoAction(await photoForm())).toEqual({ ok: false, error: "no_access" });
    expect(status.writes + status.uploads).toBe(0);
    expect((await locro()).price).toBe(45000);
  });

  it("carta_emails (case-insensitive): writes and expires sheet:menu and sheet:sections", async () => {
    status.carta = "Virginia@ElMuro.test";
    signIn("virginia@elmuro.test");
    const base = dishValues(await locro());
    const r = await saveMenuItemAction("dish", "locro", { ...base, precio: "46.000" }, base);
    expect(r).toEqual({ ok: true, data: { id: "locro", changed: ["precio"] } });
    expect((await locro()).price).toBe(46000);
    expect(cache.updateTag).toHaveBeenCalledWith("sheet:menu");
    expect(cache.updateTag).toHaveBeenCalledWith("sheet:sections");
    expect(cache.refresh).toHaveBeenCalled();
  });

  it("invalid input: invalid_data with the columns, without writing", async () => {
    signIn("virginia@elmuro.test");
    const base = dishValues(await locro());
    const r = await saveMenuItemAction("dish", "locro", { ...base, nombre_es: "", precio: -3 }, base);
    expect(r).toEqual({ ok: false, error: "invalid_data", detail: { fields: ["nombre_es", "precio"] } });
    expect(await saveMenuItemAction("dish", "locro", { ...base, foto: "https://example.com/x.jpg" }, base)).toMatchObject({ error: "invalid_data" });
    // An edit without the values the form opened with.
    expect(await saveMenuItemAction("dish", "locro", { ...base, precio: 1 })).toEqual({ ok: false, error: "invalid_data" });
    expect(await saveMenuItemAction("plato" as never, null, {})).toEqual({ ok: false, error: "invalid_data" });
    expect(await saveMenuItemAction("dish", "../locro", base, base)).toEqual({ ok: false, error: "invalid_data" });
    expect(await moveMenuItemAction("dish", "locro", "left" as never)).toEqual({ ok: false, error: "invalid_data" });
    expect(status.writes).toBe(0);
  });

  it("photo: uploads the variants and saves the 1200 WebP URL in foto", async () => {
    signIn("virginia@elmuro.test");
    const r = await uploadDishPhotoAction(await photoForm());
    expect(r.ok).toBe(true);
    expect((await locro()).photo).toMatch(/^https:\/\/abc123xyz\.public\.blob\.vercel-storage\.com\/carta\/locro\/[0-9A-Z]{26}-1200\.webp$/);
    expect(r.ok && r.data.thumb).toMatch(/-480\.webp$/);
  });

  it("photo with the store down: error and the spreadsheet untouched", async () => {
    signIn("virginia@elmuro.test");
    status.storeDown = true;
    expect(await uploadDishPhotoAction(await photoForm())).toEqual({ ok: false, error: "photo_store_unavailable" });
    expect(status.writes).toBe(0);
    expect((await locro()).photo).toBe("locro");
  });

  it("photo that isn't an image: invalid_photo", async () => {
    signIn("virginia@elmuro.test");
    const f = new FormData();
    f.set("dishId", "locro");
    f.set("photo", new Blob(["hola"], { type: "image/jpeg" }), "foto.jpg");
    expect(await uploadDishPhotoAction(f)).toEqual({ ok: false, error: "invalid_photo" });
    expect(status.writes).toBe(0);
  });

  it("photo for a dish that no longer exists: not_found, nothing written and every variant of the upload removed", async () => {
    signIn("virginia@elmuro.test");
    expect(await uploadDishPhotoAction(await photoForm("no-existe"))).toEqual({ ok: false, error: "not_found" });
    expect(status.writes).toBe(0);
    expect(status.uploads).toBe(1);
    expect(status.removed).toHaveLength(8);
    const id = /carta\/no-existe\/([0-9A-Z]{26})-/.exec(status.removed[0])?.[1];
    expect(status.removed.sort()).toEqual(
      [480, 800, 1200, 1600].flatMap((w) => ["avif", "webp"].map((f) => `https://abc123xyz.public.blob.vercel-storage.com/carta/no-existe/${id}-${w}.${f}`)).sort(),
    );
  });

  it("Config down: service_unavailable (error band), never no_access", async () => {
    signIn("virginia@elmuro.test");
    status.configDown = true;
    const base = dishValues(await locro());
    expect(await saveMenuItemAction("dish", "locro", { ...base, precio: 1 }, base)).toEqual({ ok: false, error: "service_unavailable" });
    expect(status.writes).toBe(0);
  });
});

