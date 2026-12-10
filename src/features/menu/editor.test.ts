// The menu editor (AD-21) over the local adapter (the spreadsheet's shape, in memory) and the in-memory lock: the
// I/O matrix of the spec. What the site shows comes from the same read the public pages use.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { localSheet, menuRepo, menuWriter, resetLocal } from "@/adapters/local";
import { memoryLock } from "@/adapters/lock/memory";
import { column, rowOfId } from "@/adapters/sheets/rows";
import { DISH_SCHEMA, emptyValues, type Values } from "@/features/content/schema";
import type { PhotoStore } from "@/features/photos/port";
import { fail } from "@/lib/result";
import { createEntity, deleteEntity, dishValues, moveEntity, setDishPhoto, slugify, uniqueId, updateEntity, type MenuEditorDeps } from "./editor";
import type { MenuWriter } from "./port";
import { buildMenu } from "./service";

const BLOB = "https://abc123xyz.public.blob.vercel-storage.com/carta";
const photo = (dish: string, id = "01JDQ8Z6V3X9K2M4N5P6Q7R8S9") => `${BLOB}/${dish}/${id}-1200.webp`;

function deps(over: Partial<MenuEditorDeps> = {}): MenuEditorDeps & { removed: string[][] } {
  const removed: string[][] = [];
  const photos: PhotoStore = { put: async () => ({}), remove: async (urls) => void removed.push(urls) };
  return { lock: memoryLock(), environment: "test", writer: menuWriter, photos, lockWaitMs: 100, removed, ...over };
}

/** A cell of the in-memory Carta, by id and column. */
const cell = (id: string, name: string, sheet: "Carta" | "Secciones" = "Carta") => {
  const v = localSheet(sheet);
  return v[rowOfId(v, id)! - 1][column(v[0], name)];
};

async function dish(id: string) {
  const r = await menuRepo.readMenu();
  if (!r.ok) throw new Error("no menu");
  return r.data.dishes.find((d) => d.id === id)!;
}

const valuesOf = async (id: string): Promise<Values> => dishValues(await dish(id));

/** A form save: opened with the dish's current values (`base`) and with these changes. */
async function edit(id: string, changes: Values, d: MenuEditorDeps) {
  const base = await valuesOf(id);
  return updateEntity("dish", id, { ...base, ...changes }, base, d);
}

beforeEach(() => resetLocal());

describe("menu editor", () => {
  it("edit a dish: writes only descripcion_en, and /en shows it on the next load", async () => {
    const before = localSheet("Carta").map((r) => [...r]);
    const r = await edit("ensalada-el-muro", { descripcion_en: "Greens, smoked cheese and prawns" }, deps());
    expect(r).toEqual({ ok: true, data: { id: "ensalada-el-muro", changed: ["descripcion_en"] } });
    const after = localSheet("Carta");
    const diffs = after.flatMap((row, i) => row.flatMap((c, j) => (c === before[i][j] ? [] : [[i, j]])));
    expect(diffs).toHaveLength(1);
    const m = await menuRepo.readMenu();
    const en = m.ok ? buildMenu(m.data, "en").flatMap((s) => s.dishes).find((d) => d.id === "ensalada-el-muro") : null;
    expect(en?.subtitle).toBe("Greens, smoked cheese and prawns");
  });

  it("nothing changed: no write", async () => {
    const writer: MenuWriter = { ...menuWriter, updateRows: vi.fn(menuWriter.updateRows) };
    const r = await edit("locro", {}, deps({ writer }));
    expect(r.ok && r.data.changed).toEqual([]);
    expect(writer.updateRows).not.toHaveBeenCalled();
  });

  it("new dish with an existing name: id with -2 and orden = last of its section + 1", async () => {
    const values = { ...emptyValues(DISH_SCHEMA), nombre_es: "Goulash de cordero", precio: 41000, seccion_id: "montana" };
    const r = await createEntity("dish", values, deps());
    expect(r).toEqual({ ok: true, data: { id: "goulash-de-cordero-2" } });
    const d = await dish("goulash-de-cordero-2");
    expect(d).toMatchObject({ sectionId: "montana", order: 5, price: 41000, visible: true, veggie: false });
  });

  it("a spreadsheet not migrated for the newer locales (AD-9): a new dish and section save; a German name is sheet_missing", async () => {
    const old = (rows: unknown[][]) => {
      const keep = rows[0].map((c, i) => (/_(de|pt|zh|ru|he)$/.test(String(c)) ? -1 : i)).filter((i) => i >= 0);
      return rows.map((r) => keep.map((i) => r[i])) as never;
    };
    resetLocal({ Carta: old(localSheet("Carta")), Secciones: old(localSheet("Secciones")) });
    const values = { ...emptyValues(DISH_SCHEMA), nombre_es: "Flan", precio: 9000, seccion_id: "postres" };
    expect(await createEntity("dish", values, deps())).toEqual({ ok: true, data: { id: "flan" } });
    expect(await createEntity("section", { nombre_es: "Tés", nombre_en: "", nombre_fr: "", nombre_de: "", visible: true }, deps())).toEqual({ ok: true, data: { id: "tes" } });
    expect(await createEntity("dish", { ...values, nombre_es: "Flan 2", nombre_de: "Pudding" }, deps())).toEqual({ ok: false, error: "sheet_missing" });
    expect(await edit("flan", { nombre_de: "Pudding" }, deps())).toEqual({ ok: false, error: "sheet_missing" });
    expect(await edit("flan", { precio: 9500 }, deps())).toMatchObject({ ok: true });
  });

  it("new section: slug of nombre_es, last in order", async () => {
    const r = await createEntity("section", { nombre_es: "Bebidas calientes", nombre_en: "", nombre_fr: "", visible: true }, deps());
    expect(r).toEqual({ ok: true, data: { id: "bebidas-calientes" } });
    expect(cell("bebidas-calientes", "orden", "Secciones")).toBe(9);
  });

  it("new dish in a section that doesn't exist: invalid_data, nothing written", async () => {
    const rows = localSheet("Carta").length;
    const r = await createEntity("dish", { ...emptyValues(DISH_SCHEMA), nombre_es: "X", precio: 1, seccion_id: "no-existe" }, deps());
    expect(r).toEqual({ ok: false, error: "invalid_data", detail: { fields: ["seccion_id"] } });
    expect(localSheet("Carta").length).toBe(rows);
  });

  it("text that looks like a formula: stored with ' and shown without it", async () => {
    await edit("locro", { descripcion_es: "-picante" }, deps());
    expect(cell("locro", "descripcion_es")).toBe("'-picante");
    expect((await dish("locro")).description?.es).toBe("-picante");
  });

  it("a dish deleted meanwhile: not_found", async () => {
    const values = await valuesOf("locro");
    await deleteEntity("dish", "locro", deps());
    expect(await updateEntity("dish", "locro", { ...values, precio: 1 }, values, deps())).toEqual({ ok: false, error: "not_found" });
  });

  it("moving to another section puts the dish last there", async () => {
    await edit("locro", { seccion_id: "postres" }, deps());
    expect(await dish("locro")).toMatchObject({ sectionId: "postres", order: 5 });
  });

  it("move: swaps orden with the neighbour; at the edge nothing moves", async () => {
    expect(await moveEntity("dish", "goulash-de-ternera", "up", deps())).toEqual({ ok: true, data: { id: "goulash-de-ternera", moved: true } });
    expect(cell("goulash-de-ternera", "orden")).toBe(1);
    expect(cell("goulash-de-cordero", "orden")).toBe(2);
    expect(await moveEntity("dish", "goulash-de-ternera", "up", deps())).toEqual({ ok: true, data: { id: "goulash-de-ternera", moved: false } });
  });

  it("move with a tie typed by hand: renumbers the section with the move applied", async () => {
    const v = localSheet("Carta");
    v[rowOfId(v, "goulash-de-ternera")! - 1][column(v[0], "orden")] = 1;
    await moveEntity("dish", "goulash-de-ternera", "up", deps());
    expect(["goulash-de-ternera", "goulash-de-cordero", "goulash-de-guanaco", "lasagna-de-cordero"].map((id) => cell(id, "orden"))).toEqual([1, 2, 3, 4]);
  });

  it("a section with dishes is not deleted (hidden dishes count too)", async () => {
    expect(await deleteEntity("section", "bebidas", deps())).toEqual({ ok: false, error: "section_not_empty" });
    await createEntity("section", { nombre_es: "Vacía", nombre_en: "", nombre_fr: "", visible: true }, deps());
    expect(await deleteEntity("section", "vacia", deps())).toEqual({ ok: true, data: { id: "vacia" } });
  });

  it("photo: setting a new uploaded one deletes the previous upload; removing it too", async () => {
    const d = deps();
    await setDishPhoto("locro", photo("locro", "01JDQ8Z6V3X9K2M4N5P6Q7R8S0"), d);
    expect(d.removed).toEqual([]);
    await setDishPhoto("locro", photo("locro"), d);
    expect(cell("locro", "foto")).toBe(photo("locro"));
    expect(d.removed[0]).toContain(`${BLOB}/locro/01JDQ8Z6V3X9K2M4N5P6Q7R8S0-480.avif`);
    expect(d.removed[0]).toHaveLength(8);
    await edit("locro", { foto: "" }, d);
    expect(cell("locro", "foto")).toBe("");
    expect(d.removed[1]).toContain(`${BLOB}/locro/01JDQ8Z6V3X9K2M4N5P6Q7R8S9-1200.webp`);
  });

  it("a column changed in the spreadsheet meanwhile and untouched in the form keeps the spreadsheet's value", async () => {
    const base = await valuesOf("locro");
    // Someone edits the price in the spreadsheet while the form is open with the old one.
    const v = localSheet("Carta");
    v[rowOfId(v, "locro")! - 1][column(v[0], "precio")] = 47000;
    const r = await updateEntity("dish", "locro", { ...base, nombre_en: "Locro stew" }, base, deps());
    expect(r.ok && r.data.changed).toEqual(["nombre_en"]);
    expect(cell("locro", "precio")).toBe(47000);
    expect(cell("locro", "nombre_en")).toBe("Locro stew");
  });

  it("through the form, foto can be cleared or set to a manifest key, never to an uploaded URL", async () => {
    expect(await edit("locro", { foto: "bife" }, deps())).toMatchObject({ ok: true });
    expect(cell("locro", "foto")).toBe("bife");
    expect(await edit("locro", { foto: photo("locro") }, deps())).toEqual({ ok: false, error: "invalid_data", detail: { fields: ["foto"] } });
    const values = { ...emptyValues(DISH_SCHEMA), nombre_es: "Nuevo", precio: 1, seccion_id: "postres", foto: photo("flan-casero") };
    expect(await createEntity("dish", values, deps())).toEqual({ ok: false, error: "invalid_data", detail: { fields: ["foto"] } });
  });

  it("setDishPhoto: only a photo uploaded for that dish", async () => {
    expect(await setDishPhoto("locro", photo("flan-casero"), deps())).toEqual({ ok: false, error: "invalid_data", detail: { fields: ["foto"] } });
    expect(cell("locro", "foto")).toBe("locro");
  });

  it("an uploaded photo another dish still uses (row copied in the sheet) is deleted only with its last dish", async () => {
    const d = deps();
    await setDishPhoto("locro", photo("locro"), d);
    const v = localSheet("Carta");
    v[rowOfId(v, "flan-casero")! - 1][column(v[0], "foto")] = photo("locro");
    await edit("locro", { foto: "" }, d);
    expect(d.removed).toEqual([]);
    await deleteEntity("dish", "flan-casero", d);
    expect(d.removed[0]).toContain(photo("locro"));
  });

  it("photo: someone else's URL is not saved", async () => {
    expect(await setDishPhoto("locro", "https://example.com/locro.jpg", deps())).toEqual({ ok: false, error: "invalid_data", detail: { fields: ["foto"] } });
  });

  it("deleting a dish deletes its uploaded photo", async () => {
    const d = deps();
    await setDishPhoto("flan-casero", photo("flan-casero"), d);
    await deleteEntity("dish", "flan-casero", d);
    expect(d.removed.at(-1)).toContain(`${BLOB}/flan-casero/01JDQ8Z6V3X9K2M4N5P6Q7R8S9-800.webp`);
  });

  it("two saves at once: the second waits for the lock and both are written", async () => {
    const d = deps({ lockWaitMs: 3000 });
    const [a, b] = await Promise.all([
      edit("locro", { precio: 46000 }, d),
      edit("flan-casero", { precio: 16000 }, d),
    ]);
    expect(a.ok && b.ok).toBe(true);
    expect([cell("locro", "precio"), cell("flan-casero", "precio")]).toEqual([46000, 16000]);
  });

  it("lock taken for longer than the wait: busy_retry and nothing written", async () => {
    const lock = { ...memoryLock(), acquire: async () => null };
    const r = await edit("locro", { precio: 1 }, deps({ lock, lockWaitMs: 20 }));
    expect(r).toEqual({ ok: false, error: "busy_retry" });
    expect(cell("locro", "precio")).toBe(45000);
  });

  it("uses its own lock, lock:<env>:carta", async () => {
    const keys: string[] = [];
    const lock = memoryLock();
    const spy = { ...lock, acquire: (k: string, ttl: number) => (keys.push(k), lock.acquire(k, ttl)) };
    await moveEntity("dish", "locro", "down", deps({ lock: spy }));
    expect(keys).toEqual(["lock:test:carta"]);
  });

  it("spreadsheet down: service_unavailable and nothing written", async () => {
    const writer: MenuWriter = { ...menuWriter, readForWrite: async () => fail("service_unavailable" as const), updateRows: vi.fn() };
    expect(await edit("locro", { precio: 1 }, deps({ writer }))).toEqual({ ok: false, error: "service_unavailable" });
    expect(writer.updateRows).not.toHaveBeenCalled();
  });

  it("no time left in the lock budget: service_unavailable before writing", async () => {
    let t = 0;
    const writer: MenuWriter = { ...menuWriter, updateRows: vi.fn() };
    const r = await edit("locro", { precio: 1 }, deps({ writer, ms: () => (t += 5000) }));
    expect(r).toEqual({ ok: false, error: "service_unavailable" });
    expect(writer.updateRows).not.toHaveBeenCalled();
  });
});

describe("ids", () => {
  it("slug of the Spanish name, without accents", () => {
    expect(slugify("Spätzle con salsa ¡mixta!", "plato")).toBe("spatzle-con-salsa-mixta");
    expect(slugify("Ñoquis", "plato")).toBe("noquis");
    expect(slugify("¡!", "plato")).toBe("plato");
  });

  it("unique: -2, -3…", () => {
    expect(uniqueId("Locro", ["locro", "locro-2"], "plato")).toBe("locro-3");
  });
});
