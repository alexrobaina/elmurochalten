// "Traducir lo que falta" server action (AD-21, part 3): session, panel allowlist and carta_emails before any call to
// the translator, no translator without ANTHROPIC_API_KEY, the site text rules for `text:<key>` and nothing written.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fail, ok } from "@/lib/result";
import type { TranslationRequest, Translator } from "@/features/translate/port";

const status = vi.hoisted(() => {
  process.env.PANEL_SECRET = "p".repeat(32);
  return {
    cookies: new Map<string, string>(),
    panel: "virginia@elmuro.test, mozo@elmuro.test",
    carta: "virginia@elmuro.test",
    configDown: false,
    translator: true,
    calls: [] as TranslationRequest[],
    override: {} as Record<string, string>,
    idiomas: "",
  };
});

vi.mock("next/cache", () => ({ updateTag: vi.fn(), refresh: vi.fn(), cacheTag: () => {}, cacheLife: () => {} }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (n: string) => (status.cookies.has(n) ? { name: n, value: status.cookies.get(n) } : undefined),
    set: (n: string, v: string) => void status.cookies.set(n, v),
  }),
}));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), connection: async () => {} }));

const writes = vi.hoisted(() => ({ count: 0 }));
vi.mock("@/lib/container", async () => {
  const local = await import("@/adapters/local");
  const config = {
    readConfig: async () =>
      status.configDown
        ? fail("service_unavailable" as const)
        : ok([
            { clave: "panel_emails", valor: status.panel },
            { clave: "carta_emails", valor: status.carta },
            { clave: "idiomas", valor: status.idiomas },
          ]),
  };
  const fake: Translator = {
    translate: async (req) => {
      status.calls.push(req);
      const data: Record<string, string> = {};
      for (const f of req.fields) for (const l of f.targets) data[`${f.column}_${l}`] = `${l.toUpperCase()} · ${f.es}`;
      return { ok: true, data: { ...data, ...status.override } };
    },
  };
  const counted = <T extends object>(o: T) =>
    new Proxy(o, { get: (t, k) => (typeof t[k as keyof T] === "function" ? (...a: unknown[]) => (writes.count++, (t[k as keyof T] as (...x: unknown[]) => unknown)(...a)) : t[k as keyof T]) });
  return {
    getRepos: async () => ({
      config,
      texts: local.textsRepo,
      textsWriter: counted(local.textsWriter),
      menu: local.menuRepo,
      menuWriter: counted(local.menuWriter),
      schedules: local.schedulesRepo,
      bookings: local.bookingsRepo,
    }),
    getLock: async () => null,
    getPhotoStore: async () => null,
    getBookingDeps: async () => null,
    getTranslator: async () => (status.translator ? fake : null),
  };
});

const { translateAction } = await import("./translate-actions");
const { signSession, newSession } = await import("@/features/panel/session");

const signIn = (email: string) => status.cookies.set("panel_sesion", signSession(newSession(email, Date.now()), "p".repeat(32)));
const dish = { nombre_es: "Locro", nombre_en: "", nombre_fr: "", descripcion_es: "Con zapallo", descripcion_en: "", descripcion_fr: "", precio: 40000, seccion_id: "principales", foto: "", veggie: false, visible: true };

beforeEach(() => {
  status.cookies.clear();
  status.carta = "virginia@elmuro.test";
  status.configDown = false;
  status.translator = true;
  status.calls = [];
  status.override = {};
  status.idiomas = "";
  writes.count = 0;
});

describe("translateAction", () => {
  it("no session: session_expired, no call", async () => {
    expect(await translateAction("dish", dish)).toEqual({ ok: false, error: "session_expired" });
    expect(status.calls).toHaveLength(0);
  });

  it("no session and invalid input: session_expired (the session goes first)", async () => {
    expect(await translateAction("booking" as "dish", { nombre_es: 5 } as unknown as typeof dish)).toEqual({ ok: false, error: "session_expired" });
    expect(status.calls).toHaveLength(0);
  });

  it("Spanish longer than the field takes (as a save would reject): invalid_data, no call", async () => {
    signIn("virginia@elmuro.test");
    expect(await translateAction("section", { nombre_es: "x".repeat(61), nombre_en: "", nombre_fr: "", visible: true })).toEqual({ ok: false, error: "invalid_data" });
    expect(status.calls).toHaveLength(0);
  });

  it("outside carta_emails: no_access, no call", async () => {
    signIn("mozo@elmuro.test");
    expect(await translateAction("dish", dish)).toEqual({ ok: false, error: "no_access" });
    expect(status.calls).toHaveLength(0);
  });

  it("Config down: service_unavailable, no call", async () => {
    signIn("virginia@elmuro.test");
    status.configDown = true;
    expect(await translateAction("dish", dish)).toEqual({ ok: false, error: "service_unavailable" });
    expect(status.calls).toHaveLength(0);
  });

  it("no ANTHROPIC_API_KEY: translate_unavailable", async () => {
    signIn("virginia@elmuro.test");
    status.translator = false;
    expect(await translateAction("dish", dish)).toEqual({ ok: false, error: "translate_unavailable" });
  });

  it("new dish: EN/FR filled in the answer, nothing written, only the Spanish texts sent", async () => {
    signIn("virginia@elmuro.test");
    expect(await translateAction("dish", dish)).toEqual({
      ok: true,
      data: { values: { nombre_en: "EN · Locro", nombre_fr: "FR · Locro", descripcion_en: "EN · Con zapallo", descripcion_fr: "FR · Con zapallo" }, skipped: [] },
    });
    expect(writes.count).toBe(0);
    expect(JSON.stringify(status.calls)).not.toMatch(/40000|principales|elmuro\.test/);
  });

  it("idiomas = es,en,de: German is translated, French (off) isn't; only the form's shown tabs among them", async () => {
    signIn("virginia@elmuro.test");
    status.idiomas = "es,en,de";
    const r = await translateAction("section", { nombre_es: "Postres", nombre_en: "Desserts", nombre_fr: "", nombre_de: "", visible: true }, ["es", "en", "de"]);
    expect(r).toEqual({ ok: true, data: { values: { nombre_de: "DE · Postres" }, skipped: [] } });
    expect(status.calls.at(-1)?.targets).toEqual(["de"]);
    // A form opened before German was on (tabs es, en, fr): nothing to fill there; French is off now.
    expect(await translateAction("section", { nombre_es: "Postres", nombre_en: "Desserts", nombre_fr: "", nombre_de: "", visible: true }, ["es", "en", "fr"])).toEqual({
      ok: false,
      error: "nothing_to_translate",
    });
  });

  it("section, partial: a written translation stays", async () => {
    signIn("virginia@elmuro.test");
    const r = await translateAction("section", { nombre_es: "Postres", nombre_en: "Desserts", nombre_fr: "", visible: true });
    expect(r).toEqual({ ok: true, data: { values: { nombre_fr: "FR · Postres" }, skipped: [] } });
  });

  it("site text with {n}: kept; a translation without it is skipped", async () => {
    signIn("virginia@elmuro.test");
    status.override = { texto_fr: "Depuis des saisons nous cuisinons." };
    const r = await translateAction("text:m.title", { texto_es: "Hace {n} temporadas que cocinamos.", texto_en: "", texto_fr: "" });
    expect(r).toEqual({ ok: true, data: { values: { texto_en: "EN · Hace {n} temporadas que cocinamos." }, skipped: ["texto_fr"] } });
  });

  it("site text: the code text's rules apply (a draft marker is dropped)", async () => {
    signIn("virginia@elmuro.test");
    status.override = { texto_en: "A [draft] line", texto_fr: "Une ligne démo" };
    const r = await translateAction("text:h.lede", { texto_es: "Una bajada nueva", texto_en: "", texto_fr: "" });
    expect(r).toEqual({ ok: true, data: { values: {}, skipped: ["texto_en", "texto_fr"] } });
  });

  it("site text left empty in Spanish: the code text isn't translated", async () => {
    signIn("virginia@elmuro.test");
    expect(await translateAction("text:h.lede", { texto_es: "", texto_en: "", texto_fr: "" })).toEqual({ ok: false, error: "nothing_to_translate" });
    expect(status.calls).toHaveLength(0);
  });

  it("unknown kind, non-editable key or bad values: invalid_data, no call", async () => {
    signIn("virginia@elmuro.test");
    expect(await translateAction("booking" as "dish", dish)).toEqual({ ok: false, error: "invalid_data" });
    expect(await translateAction("text:meta.title", { texto_es: "x", texto_en: "", texto_fr: "" })).toEqual({ ok: false, error: "invalid_data" });
    expect(await translateAction("dish", { ...dish, nombre_es: 5 } as unknown as typeof dish)).toEqual({ ok: false, error: "invalid_data" });
    expect(status.calls).toHaveLength(0);
  });
});
