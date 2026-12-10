// Data for the panel's Carta screen (AD-21): every section and dish, hidden ones included, with the values the form
// edits, a thumbnail and the missing translations. Read from the cached display read (AD-10); what decides a write is
// the editor's uncached read under the lock.
import { defaultImageUrl, image, imageUrl, isImageKey } from "@/content/images";
import { DISH_SCHEMA, SECTION_SCHEMA, missingTranslations, type Values } from "@/features/content/schema";
import { dishValues, sectionValues, type MenuEditorDeps } from "@/features/menu/editor";
import { isUploadedPhoto, uploadedVariant } from "@/features/photos/urls";
import type { Locale } from "@/lib/i18n";
import { getLock, getPhotoStore, getRepos } from "@/lib/container";
import { loadEnabledLocales } from "@/lib/locales";
import { log } from "@/lib/log";

export type EditorDish = { id: string; values: Values; thumb?: string; missing: Locale[] };
/** `id` "" groups dishes whose section no longer exists (edited in the spreadsheet): they can be moved to another one. */
export type EditorSection = { id: string; values: Values; missing: Locale[]; dishes: EditorDish[] };
/** `locales`: the site's enabled languages (AD-9): the form's tabs and what "falta EN" looks at. */
export type EditorData = { sections: EditorSection[]; photoUpload: boolean; locales: Locale[] };

/**
 * Small preview for the panel: 480 px WebP of a manifest photo or of an uploaded one. Reference (stock) photos get none,
 * as on the site, which doesn't show them in the menu.
 */
export function photoThumb(photo: string | undefined): string | undefined {
  if (!photo) return undefined;
  if (isImageKey(photo)) {
    if (image(photo).origin === "reference") return undefined;
    const widths = image(photo).variants?.widths ?? [];
    return widths.length ? imageUrl(photo, widths[0]) : defaultImageUrl(photo) || undefined;
  }
  return isUploadedPhoto(photo) ? uploadedVariant(photo, 480, "webp") : undefined;
}

const inOrder = <T extends { order: number }>(items: T[]) => items.map((x, i) => ({ x, i })).sort((a, b) => a.x.order - b.x.order || a.i - b.i).map((p) => p.x);

export async function loadMenuEditor(): Promise<{ ok: true; data: EditorData } | { ok: false }> {
  try {
    const [repos, store, locales] = await Promise.all([getRepos(), getPhotoStore(), loadEnabledLocales()]);
    const r = await repos.menu.readMenu();
    if (!r.ok) return { ok: false };
    const { sections, dishes } = r.data;
    const dishView = (d: (typeof dishes)[number]): EditorDish => {
      const values = dishValues(d);
      return { id: d.id, values, thumb: photoThumb(String(values.foto) || undefined), missing: missingTranslations(DISH_SCHEMA, values, locales) };
    };
    const list: EditorSection[] = inOrder(sections).map((s) => {
      const values = sectionValues(s);
      return { id: s.id, values, missing: missingTranslations(SECTION_SCHEMA, values, locales), dishes: inOrder(dishes.filter((d) => d.sectionId === s.id)).map(dishView) };
    });
    const orphans = inOrder(dishes.filter((d) => !sections.some((s) => s.id === d.sectionId)));
    if (orphans.length) list.push({ id: "", values: { nombre_es: "Platos sin sección" }, missing: [], dishes: orphans.map(dishView) });
    return { ok: true, data: { sections: list, photoUpload: store !== null, locales } };
  } catch (error) {
    log({ event: "panel_menu_read_failed", error });
    return { ok: false };
  }
}

/** The editor's dependencies: the `carta` lock, the writer and the photo store (null: uploads off). null: no lock. */
export async function menuEditorDeps(): Promise<MenuEditorDeps | null> {
  try {
    const [lock, repos, photos] = await Promise.all([getLock(), getRepos(), getPhotoStore()]);
    return lock ? { ...lock, writer: repos.menuWriter, photos } : null;
  } catch (error) {
    log({ event: "panel_menu_no_deps", error });
    return null;
  }
}
