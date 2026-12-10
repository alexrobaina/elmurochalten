// Data for the panel's Ajustes screen (AD-21, part 3b): the week's arrival times by day, the tables in order and the
// Config values the panel edits, with the select options (manifest photos, the menu's dishes). Read from the cached
// display reads (AD-10); what decides a write is the editor's uncached read under the `reservas` lock.
import type { SelectOption } from "@/components/panel/EntityForm";
import { image, isImageKey } from "@/content/images";
import type { Values } from "@/features/content/schema";
import { configValues, tablePhotoKeys, tableValues, type SettingsEditorDeps } from "@/features/settings/editor";
import { WEEKDAYS, largestWebTable } from "@/features/settings/schemas";
import { getLock, getRepos } from "@/lib/container";
import { parseLocaleList, type Locale } from "@/lib/i18n";
import { log } from "@/lib/log";

export type SettingsDay = { weekday: number; label: string; times: { time: string; active: boolean }[] };
export type SettingsTable = { id: string; name: string; values: Values };
export type SettingsData = {
  days: SettingsDay[];
  tables: SettingsTable[];
  config: Values;
  options: { tablePhotos: SelectOption[]; dishes: SelectOption[] };
  /** Dishes that don't show in the menu (hidden, or in a hidden section): the signature dish warning. */
  hiddenDishes: string[];
  /** The largest party an active web table takes (AD-4), or 0. */
  largest: number;
  /** The site's enabled languages (AD-9): the tabs of the localized fields (Horario de atención). */
  locales: Locale[];
  /** Rows the parser skipped, by tab: they don't show here (Avisos lists them). */
  problems: { sheet: string; count: number }[];
};

/** What a manifest photo shows, from its Spanish alt: "El salón de El Muro", "Cordero en la cruz sobre las brasas…". */
function photoLabel(key: string): string {
  const alt = isImageKey(key) ? image(key).alt.es.split(/[:;,]/)[0].trim() : key;
  return alt.length > 44 ? `${alt.slice(0, 42).trimEnd()}…` : alt;
}

const inOrder = <T extends { order: number }>(items: T[]) => items.map((x, i) => ({ x, i })).sort((a, b) => a.x.order - b.x.order || a.i - b.i).map((p) => p.x);

export async function loadSettingsEditor(): Promise<{ ok: true; data: SettingsData } | { ok: false }> {
  try {
    const repos = await getRepos();
    const [schedules, snapshot, config, menu] = await Promise.all([repos.schedules.readSchedules(), repos.bookings.readSnapshot(), repos.config.readConfig(), repos.menu.readMenu()]);
    if (!schedules.ok || !snapshot.ok || !config.ok) return { ok: false };

    const days = WEEKDAYS.map((d) => {
      // A time typed twice shows once, as on if any of its rows is (like what the widget offers).
      const seen = new Map<string, boolean>();
      for (const s of schedules.data) if (s.weekday === d.value) seen.set(s.time, (seen.get(s.time) ?? false) || s.active);
      return { weekday: d.value, label: d.label, times: [...seen].sort(([a], [b]) => a.localeCompare(b)).map(([time, active]) => ({ time, active })) };
    });

    const photoKeys = tablePhotoKeys();
    const tables = inOrder(snapshot.data.tables).map((t) => {
      const values = tableValues(t);
      // A photo that isn't among the options (an unknown key typed in the sheet) shows as none and is only rewritten if changed.
      if (!photoKeys.includes(String(values.foto))) values.foto = "";
      return { id: t.id, name: t.name, values };
    });

    const values = configValues(config.data);
    // The menu is only for the signature dish: if it can't be read, that select offers just "Ninguno" and the current one.
    const sections = menu.ok ? menu.data.sections : [];
    const visibleSection = new Set(sections.filter((s) => s.visible).map((s) => s.id));
    const sectionOrder = new Map(inOrder(sections).map((s, i) => [s.id, i]));
    const dishes = menu.ok ? [...menu.data.dishes].sort((a, b) => (sectionOrder.get(a.sectionId) ?? 99) - (sectionOrder.get(b.sectionId) ?? 99) || a.order - b.order) : [];
    const hiddenDishes = dishes.filter((d) => !d.visible || !visibleSection.has(d.sectionId)).map((d) => d.id);
    const featured = String(values.plato_destacado ?? "");
    const dishOptions = dishes
      .filter((d) => !hiddenDishes.includes(d.id) || d.id === featured)
      .map((d) => ({ value: d.id, label: hiddenDishes.includes(d.id) ? `${d.name.es} (oculto)` : d.name.es }));
    if (featured && !dishOptions.some((o) => o.value === featured)) dishOptions.unshift({ value: featured, label: `${featured} (no está en la carta)` });

    const count = (sheet: string) => snapshot.data.problems.filter((p) => p.sheet === sheet).length;
    return {
      ok: true,
      data: {
        days,
        tables,
        config: values,
        options: { tablePhotos: photoKeys.map((k) => ({ value: k, label: photoLabel(k) })), dishes: dishOptions },
        hiddenDishes,
        largest: largestWebTable(snapshot.data.tables),
        locales: parseLocaleList(String(values.idiomas)).locales,
        problems: ["Horarios", "Mesas", "Config"].map((sheet) => ({ sheet, count: count(sheet) })).filter((p) => p.count > 0),
      },
    };
  } catch (error) {
    log({ event: "panel_settings_read_failed", error });
    return { ok: false };
  }
}

/** The editor's dependencies: the `reservas` lock (the bookings one) and the writer. null: no lock. */
export async function settingsEditorDeps(): Promise<SettingsEditorDeps | null> {
  try {
    const [lock, repos] = await Promise.all([getLock(), getRepos()]);
    return lock ? { ...lock, writer: repos.settingsWriter } : null;
  } catch (error) {
    log({ event: "panel_settings_no_deps", error });
    return null;
  }
}
