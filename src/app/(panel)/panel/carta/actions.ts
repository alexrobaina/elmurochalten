"use server";
// Carta screen server actions (AD-21). Each one validates its input with zod, checks the session, the panel allowlist
// and `carta_emails`, writes through the menu editor (under the `carta` lock) and, if it wrote, expires `sheet:menu` and
// `sheet:sections` and refreshes: the site shows the change on its next load, within seconds.
import { refresh } from "next/cache";
import { z } from "zod";
import { invalidColumns, zodOf, type Values } from "@/features/content/schema";
import { createEntity, deleteEntity, moveEntity, setDishPhoto, updateEntity, SCHEMAS, type MenuEditError, type MenuEditResult } from "@/features/menu/editor";
import type { MenuKind } from "@/features/menu/port";
import { isMenuPhoto } from "@/features/menu/service";
import { MAX_PHOTO_BYTES, removeUploadedPhoto, uploadDishPhoto } from "@/features/photos/service";
import { getPhotoStore } from "@/lib/container";
import { log } from "@/lib/log";
import { expireTags } from "@/lib/panel/expire";
import { menuEditorDeps, photoThumb } from "@/lib/panel/menu";
import type { MenuEditorDeps } from "@/features/menu/editor";
import { actionSession, canEditMenu } from "@/lib/panel/session";
import { TAGS } from "@/lib/tags";

export type MenuActionError = MenuEditError | "session_expired" | "no_access" | "invalid_photo" | "photo_store_unavailable";
export type MenuResponse<T> = { ok: true; data: T } | { ok: false; error: MenuActionError; detail?: { fields?: string[] } };

const INVALID = { ok: false as const, error: "invalid_data" as const };
const kindSchema = z.enum(["section", "dish"]);
/** The same slug rule as the Carta and Secciones parser. */
const idSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

/** Session, panel allowlist and carta_emails, in that order; then the editor's dependencies. */
async function withMenu<T>(fn: (deps: MenuEditorDeps) => Promise<MenuResponse<T>>): Promise<MenuResponse<T>> {
  const s = await actionSession();
  if (s.status === "no_session" || s.status === "no_access") return { ok: false, error: "session_expired" };
  if (s.status === "config_down") return { ok: false, error: "service_unavailable" };
  const access = await canEditMenu(s.email);
  // Config down: error band, never "no access" (AD-8).
  if (access === "config_down") return { ok: false, error: "service_unavailable" };
  if (access === "no") return { ok: false, error: "no_access" };
  const deps = await menuEditorDeps();
  if (!deps) return { ok: false, error: "service_unavailable" };
  return fn(deps);
}

/** After a write: the site and this screen read again (AD-10). */
function afterWrite<T>(r: MenuEditResult<T>): MenuEditResult<T> {
  if (!r.ok) return r;
  expireTags([TAGS.menu, TAGS.sections]);
  try {
    refresh();
  } catch {}
  return r;
}

function validValues(kind: MenuKind, values: unknown): { ok: true; data: Values } | { ok: false; error: "invalid_data"; detail: { fields: string[] } } {
  const v = zodOf(SCHEMAS[kind], { isPhoto: isMenuPhoto }).safeParse(values);
  return v.success ? { ok: true, data: v.data as Values } : { ok: false, error: "invalid_data", detail: { fields: invalidColumns(v.error) } };
}

/**
 * New (id null) or edit. An edit also sends `base`, the values the form opened with: only what the person changed is
 * written, so a change made in the spreadsheet meanwhile isn't overwritten. Returns the id: a new one is the slug of
 * nombre_es and never changes.
 */
export async function saveMenuItemAction(kind: MenuKind, id: string | null, values: Values, base?: Values): Promise<MenuResponse<{ id: string }>> {
  const k = kindSchema.safeParse(kind);
  if (!k.success || (id !== null && !idSchema.safeParse(id).success)) return INVALID;
  const v = validValues(k.data, values);
  if (!v.ok) return v;
  if (id === null) return withMenu(async (deps) => afterWrite(await createEntity(k.data, v.data, deps)));
  const b = validValues(k.data, base);
  if (!b.ok) return INVALID;
  return withMenu(async (deps) => afterWrite(await updateEntity(k.data, id, v.data, b.data, deps)));
}

export async function moveMenuItemAction(kind: MenuKind, id: string, direction: "up" | "down"): Promise<MenuResponse<{ id: string; moved: boolean }>> {
  if (!kindSchema.safeParse(kind).success || !idSchema.safeParse(id).success || (direction !== "up" && direction !== "down")) return INVALID;
  return withMenu(async (deps) => afterWrite(await moveEntity(kind, id, direction, deps)));
}

export async function deleteMenuItemAction(kind: MenuKind, id: string): Promise<MenuResponse<{ id: string }>> {
  if (!kindSchema.safeParse(kind).success || !idSchema.safeParse(id).success) return INVALID;
  return withMenu(async (deps) => afterWrite(await deleteEntity(kind, id, deps)));
}

const uploadSchema = z.object({
  dishId: idSchema,
  photo: z.instanceof(Blob).refine((f) => f.size > 0 && f.size <= MAX_PHOTO_BYTES),
});

/**
 * A dish photo, already shrunk by the browser (longest side ≤ 2000 px). It is validated and its variants uploaded
 * first; only then is `foto` written. If the store fails, the spreadsheet is not touched. The previous uploaded photo
 * is deleted from the store.
 */
export async function uploadDishPhotoAction(form: FormData): Promise<MenuResponse<{ id: string; thumb?: string }>> {
  if (!(form instanceof FormData)) return INVALID;
  const v = uploadSchema.safeParse({ dishId: form.get("dishId"), photo: form.get("photo") });
  if (!v.success) return v.error.issues.some((i) => i.path[0] === "photo") ? { ok: false, error: "invalid_photo" } : INVALID;
  return withMenu(async (deps) => {
    const store = await getPhotoStore();
    if (!store) return { ok: false, error: "photo_store_unavailable" };
    const bytes = Buffer.from(await v.data.photo.arrayBuffer());
    const up = await uploadDishPhoto(bytes, v.data.dishId, store);
    if (!up.ok) return up;
    const r = afterWrite(await setDishPhoto(v.data.dishId, up.data.url, deps));
    if (!r.ok) {
      // Nothing points to the new photo: it goes.
      log({ event: "menu_photo_not_saved", id: v.data.dishId, error: r.error });
      await removeUploadedPhoto(up.data.url, store);
      return r;
    }
    return { ok: true, data: { id: v.data.dishId, thumb: photoThumb(up.data.url) } };
  });
}
