// The menu editor (AD-21): the only functions that write Secciones and Carta. All take the `carta` lock (the same
// adapter and budgets as bookings, AD-3), read uncached inside it, find rows by `id` and columns by header, and write
// only the cells that change (AD-13, AD-14). Uploaded photos that stop being used are deleted after the write.
import { columnsOf, DISH_SCHEMA, SECTION_SCHEMA, type EntitySchema, type Values } from "@/features/content/schema";
import { UPDATE_MS, hasTimeToWrite, withLock, type LockDeps } from "@/features/bookings/lock";
import type { PhotoStore } from "@/features/photos/port";
import { removeUploadedPhoto } from "@/features/photos/service";
import { isImageKey } from "@/content/images";
import { isUploadedPhoto, uploadedPhotoDish } from "@/features/photos/urls";
import { log } from "@/lib/log";
import type { MenuCells, MenuKind, MenuWriter } from "./port";
import { isMenuPhoto } from "./service";
import type { Dish, MenuSection, RawMenu } from "./types";

export const MENU_EDIT_ERRORS = ["invalid_data", "not_found", "section_not_empty", "busy_retry", "service_unavailable"] as const;
export type MenuEditError = (typeof MENU_EDIT_ERRORS)[number];
export type MenuEditFailure = { ok: false; error: MenuEditError; detail?: { fields?: string[] } };
export type MenuEditResult<T> = { ok: true; data: T } | MenuEditFailure;

export type MenuEditorDeps = LockDeps & { writer: MenuWriter; photos: PhotoStore | null };

export const SCHEMAS: Record<MenuKind, EntitySchema> = { section: SECTION_SCHEMA, dish: DISH_SCHEMA };

const failure = (error: MenuEditError, fields?: string[]): MenuEditFailure => (fields ? { ok: false, error, detail: { fields } } : { ok: false, error });

// ── Values: what the form edits, by column ────────────────────────────────────────────────────────────

export function sectionValues(s: MenuSection): Values {
  return { nombre_es: s.name.es, nombre_en: s.name.en ?? "", nombre_fr: s.name.fr ?? "", visible: s.visible };
}

/** A `foto` that the site would discard (an unknown key or someone else's URL) shows as "no photo". */
export function dishValues(d: Dish): Values {
  return {
    nombre_es: d.name.es,
    nombre_en: d.name.en ?? "",
    nombre_fr: d.name.fr ?? "",
    descripcion_es: d.description?.es ?? "",
    descripcion_en: d.description?.en ?? "",
    descripcion_fr: d.description?.fr ?? "",
    precio: d.price,
    seccion_id: d.sectionId,
    foto: d.photo && isMenuPhoto(d.photo) ? d.photo : "",
    veggie: d.veggie,
    visible: d.visible,
  };
}

/**
 * Columns to write (AD-14): those the person changed in the form (`next` differs from `base`, the values the form
 * opened with) and that differ from the spreadsheet now. A column changed in the spreadsheet meanwhile and left
 * alone in the form keeps the spreadsheet's value.
 */
export function changedCells(schema: EntitySchema, current: Values, next: Values, base: Values): MenuCells {
  const cells: MenuCells = {};
  for (const c of columnsOf(schema)) {
    if (!(c in next)) continue;
    if (next[c] !== base[c] && next[c] !== current[c]) cells[c] = next[c];
  }
  return cells;
}

/** Through the form, `foto` can only be cleared or set to a manifest key: uploads go through setDishPhoto. */
const formPhotoOk = (v: unknown) => v === undefined || v === "" || isImageKey(v);

/** An uploaded photo can be deleted from the store only if no other dish points to it (a row copied in the sheet). */
const unusedPhoto = (menu: RawMenu, dishId: string, photo: string | undefined) =>
  isUploadedPhoto(photo) && !menu.dishes.some((d) => d.id !== dishId && d.photo === photo) ? photo : undefined;

// ── Ids and order ─────────────────────────────────────────────────────────────────────────────────────

/** Slug of a name: lowercase, no accents, words joined by hyphens. "Goulash de cordero" → "goulash-de-cordero". */
export function slugify(name: string, fallback: string): string {
  const s = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/ñ/g, "n")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 56)
    .replace(/-+$/, "");
  return s || fallback;
}

/** Unique id: the slug, or the slug with -2, -3… if it already exists. Never changes afterwards. */
export function uniqueId(name: string, taken: Iterable<string>, fallback: string): string {
  const used = new Set(taken);
  const base = slugify(name, fallback);
  if (!used.has(base)) return base;
  for (let n = 2; ; n++) if (!used.has(`${base}-${n}`)) return `${base}-${n}`;
}

const nextOrder = (items: { order: number }[]) => items.reduce((m, x) => Math.max(m, x.order), 0) + 1;

/** The list in display order: by `orden`, and by row (read order) on a tie. */
const inOrder = <T extends { order: number }>(items: T[]) => items.map((x, i) => ({ x, i })).sort((a, b) => a.x.order - b.x.order || a.i - b.i).map((p) => p.x);

const siblings = (menu: RawMenu, kind: MenuKind, id: string) => {
  if (kind === "section") return inOrder(menu.sections);
  const d = menu.dishes.find((x) => x.id === id);
  return d ? inOrder(menu.dishes.filter((x) => x.sectionId === d.sectionId)) : [];
};

const find = (menu: RawMenu, kind: MenuKind, id: string): MenuSection | Dish | undefined =>
  kind === "section" ? menu.sections.find((s) => s.id === id) : menu.dishes.find((d) => d.id === id);

// ── Operations ────────────────────────────────────────────────────────────────────────────────────────

type Inner<T> = MenuEditResult<T> & { removePhoto?: string };

/**
 * Runs an operation under the `carta` lock with its uncached read. Lock busy: `busy_retry`. Spreadsheet down,
 * exception or no time left in the budget: `service_unavailable`. Uploaded photos left unused are deleted after
 * releasing the lock.
 */
async function operate<T>(deps: MenuEditorDeps, event: string, fn: (menu: RawMenu, start: number) => Promise<Inner<T>>): Promise<MenuEditResult<T>> {
  let r: { acquired: false } | { acquired: true; value: Inner<T> };
  try {
    r = await withLock(
      deps,
      async (start) => {
        const read = await deps.writer.readForWrite();
        if (!read.ok) return failure("service_unavailable");
        return fn(read.data, start);
      },
      "carta",
    );
  } catch (error) {
    log({ event: `${event}_failed`, error });
    return failure("service_unavailable");
  }
  if (!r.acquired) return failure("busy_retry");
  const { removePhoto, ...v } = r.value;
  if (!v.ok) {
    if (v.error === "service_unavailable") log({ event: `${event}_failed` });
    return v as MenuEditFailure;
  }
  log({ event, ...(typeof v.data === "object" && v.data && "id" in v.data ? { id: (v.data as { id: string }).id } : {}) });
  if (removePhoto) await removeUploadedPhoto(removePhoto, deps.photos);
  return v as MenuEditResult<T>;
}

const noTime = (deps: MenuEditorDeps, start: number) => !hasTimeToWrite(deps, start, UPDATE_MS);

/** A new section or dish. `values` already validated against the schema (zodOf). Returns its id. */
export function createEntity(kind: MenuKind, values: Values, deps: MenuEditorDeps): Promise<MenuEditResult<{ id: string }>> {
  return operate(deps, `menu_${kind}_created`, async (menu, start) => {
    const name = String(values.nombre_es ?? "");
    let cells: MenuCells;
    let id: string;
    if (kind === "section") {
      id = uniqueId(name, menu.sections.map((s) => s.id), "seccion");
      cells = { ...pick(SECTION_SCHEMA, values), id, orden: nextOrder(menu.sections) };
    } else {
      if (!formPhotoOk(values.foto)) return failure("invalid_data", ["foto"]);
      const sectionId = String(values.seccion_id ?? "");
      if (!menu.sections.some((s) => s.id === sectionId)) return failure("invalid_data", ["seccion_id"]);
      id = uniqueId(name, menu.dishes.map((d) => d.id), "plato");
      cells = { ...pick(DISH_SCHEMA, values), id, seccion_id: sectionId, orden: nextOrder(menu.dishes.filter((d) => d.sectionId === sectionId)) };
    }
    if (noTime(deps, start)) return failure("service_unavailable");
    const w = await deps.writer.addRow(kind, cells);
    return w.ok ? { ok: true, data: { id } } : failure(w.error);
  });
}

/**
 * Changes a section or dish: writes only the columns the person changed (`values` against `base`, what the form opened
 * with) that differ from the spreadsheet now. Moving a dish to another section puts it last.
 */
export function updateEntity(
  kind: MenuKind,
  id: string,
  values: Values,
  base: Values,
  deps: MenuEditorDeps,
): Promise<MenuEditResult<{ id: string; changed: string[] }>> {
  return operate(deps, `menu_${kind}_updated`, async (menu, start) => {
    const current = find(menu, kind, id);
    if (!current) return failure("not_found");
    const schema = SCHEMAS[kind];
    const before = kind === "section" ? sectionValues(current as MenuSection) : dishValues(current as Dish);
    const cells = changedCells(schema, before, pick(schema, values), pick(schema, base));
    if ("foto" in cells && !formPhotoOk(cells.foto)) return failure("invalid_data", ["foto"]);
    if (kind === "dish" && "seccion_id" in cells) {
      const sectionId = String(cells.seccion_id);
      if (!menu.sections.some((s) => s.id === sectionId)) return failure("invalid_data", ["seccion_id"]);
      cells.orden = nextOrder(menu.dishes.filter((d) => d.sectionId === sectionId && d.id !== id));
    }
    const changed = Object.keys(cells);
    if (!changed.length) return { ok: true, data: { id, changed } };
    if (noTime(deps, start)) return failure("service_unavailable");
    const w = await deps.writer.updateRows(kind, [{ id, cells }]);
    if (!w.ok) return failure(w.error);
    const previous = kind === "dish" ? (current as Dish).photo : undefined;
    return { ok: true, data: { id, changed }, removePhoto: "foto" in cells ? unusedPhoto(menu, id, previous) : undefined };
  });
}

/** Moves a section (or a dish within its section) one place up or down: swaps `orden` with its neighbour. */
export function moveEntity(kind: MenuKind, id: string, direction: "up" | "down", deps: MenuEditorDeps): Promise<MenuEditResult<{ id: string; moved: boolean }>> {
  return operate<{ id: string; moved: boolean }>(deps, `menu_${kind}_moved`, async (menu, start) => {
    if (!find(menu, kind, id)) return failure("not_found");
    const list = siblings(menu, kind, id);
    const i = list.findIndex((x) => x.id === id);
    const j = direction === "up" ? i - 1 : i + 1;
    if (j < 0 || j >= list.length) return { ok: true, data: { id, moved: false } };
    const a = list[i];
    const b = list[j];
    let changes: { id: string; cells: MenuCells }[];
    if (a.order !== b.order) {
      changes = [
        { id: a.id, cells: { orden: b.order } },
        { id: b.id, cells: { orden: a.order } },
      ];
    } else {
      // A tie (typed by hand in the spreadsheet): swapping changes nothing, so the list is numbered 1…n with the move
      // applied, writing only the rows whose `orden` changes.
      const next = [...list];
      [next[i], next[j]] = [next[j], next[i]];
      changes = next.flatMap((x, k) => (x.order === k + 1 ? [] : [{ id: x.id, cells: { orden: k + 1 } }]));
    }
    if (noTime(deps, start)) return failure("service_unavailable");
    const w = await deps.writer.updateRows(kind, changes);
    return w.ok ? { ok: true, data: { id, moved: true } } : failure(w.error);
  });
}

/** Deletes a dish, or a section with no dishes (`section_not_empty` otherwise, hidden dishes included). */
export function deleteEntity(kind: MenuKind, id: string, deps: MenuEditorDeps): Promise<MenuEditResult<{ id: string }>> {
  return operate(deps, `menu_${kind}_deleted`, async (menu, start) => {
    const current = find(menu, kind, id);
    if (!current) return failure("not_found");
    if (kind === "section" && menu.dishes.some((d) => d.sectionId === id)) return failure("section_not_empty");
    if (noTime(deps, start)) return failure("service_unavailable");
    const w = await deps.writer.deleteRow(kind, id);
    if (!w.ok) return failure(w.error);
    const photo = kind === "dish" ? (current as Dish).photo : undefined;
    return { ok: true, data: { id }, removePhoto: unusedPhoto(menu, id, photo) };
  });
}

/**
 * Sets a dish's photo to an already uploaded one (its URL). The previous uploaded photo is deleted. If the dish is
 * gone or the write fails, the caller deletes the new upload (nothing points to it).
 */
export function setDishPhoto(id: string, url: string, deps: MenuEditorDeps): Promise<MenuEditResult<{ id: string }>> {
  return operate(deps, "menu_dish_photo", async (menu, start) => {
    const dish = menu.dishes.find((d) => d.id === id);
    if (!dish) return failure("not_found");
    // Only a photo uploaded for this dish: never another dish's files (which a later replace would delete).
    if (!isMenuPhoto(url) || uploadedPhotoDish(url) !== id) return failure("invalid_data", ["foto"]);
    if (dish.photo === url) return { ok: true, data: { id } };
    if (noTime(deps, start)) return failure("service_unavailable");
    const w = await deps.writer.updateRows("dish", [{ id, cells: { foto: url } }]);
    if (!w.ok) return failure(w.error);
    return { ok: true, data: { id }, removePhoto: unusedPhoto(menu, id, dish.photo) };
  });
}

/** Only the schema's columns, from already validated values. */
function pick(schema: EntitySchema, values: Values): Values {
  return Object.fromEntries(columnsOf(schema).filter((c) => c in values).map((c) => [c, values[c]]));
}
