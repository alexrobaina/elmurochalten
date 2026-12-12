// Data for the panel's Textos screen (AD-21, part 2): the editable site texts by block, in page order, with what the
// sheet has for each one and the code texts (shown as the field placeholder: what the site shows if it's left empty).
// The panel never shows a `{placeholder}` (12/12/2026): the code texts come filled in, as the site shows them today.
// Read from the cached display read (AD-10); what decides a write is the editor's uncached read under the lock.
import { localize, type TextKey } from "@/content/dictionaries";
import { TEXT_GROUPS } from "@/content/editable-texts";
import { seasons } from "@/content/site";
import { getConfig } from "@/features/config/service";
import type { Values } from "@/features/content/schema";
import { codeTexts, codeLocales, textValues } from "@/features/texts/service";
import { textColumn, textMax } from "@/features/texts/schema";
import type { TextsEditorDeps } from "@/features/texts/editor";
import { languageList, LOCALES, type Locale } from "@/lib/i18n";
import { getLock, getRepos } from "@/lib/container";
import { loadEnabledLocales } from "@/lib/locales";
import { log } from "@/lib/log";

export type EditorText = {
  key: string;
  label: string;
  long: boolean;
  /** Longest text this place takes. */
  max: number;
  /** The sheet's texts by column ("" = the code text). */
  values: Values;
  /** The code texts by column, with their `{placeholders}`: what the rules check against. */
  code: Record<string, string>;
  /** The code texts by column as the site shows them today ("Hace 25 temporadas"): what the panel shows. */
  shown: Record<string, string>;
  /** Some locale has its own text in the sheet. */
  edited: boolean;
  /** Spanish is edited but these locales still show the code text. */
  stale: Locale[];
};
export type EditorTextGroup = { id: string; label: string; texts: EditorText[] };

/** `sheet_missing`: the spreadsheet has no Textos tab yet (needs the migration); nothing can be saved. */
/** `locales`: the site's enabled languages (AD-9): the form's tabs and what "revisá EN" looks at. */
export type TextsEditorRead = { ok: true; data: EditorTextGroup[]; locales: Locale[] } | { ok: false; error: "service_unavailable" | "sheet_missing" };

export async function loadTextsEditor(): Promise<TextsEditorRead> {
  try {
    const [repos, locales] = await Promise.all([getRepos(), loadEnabledLocales()]);
    const [r, { config }] = await Promise.all([repos.texts.readTexts(), getConfig(repos.config)]);
    if (!r.ok) return { ok: false, error: r.error };
    // The same values the site puts in the code texts.
    const shown = (key: TextKey) =>
      Object.fromEntries(LOCALES.map((l) => [textColumn(l), localize(l, key, { n: seasons, idiomas: languageList(locales, l), tolerancia_min: config.tolerancia_min })]));
    const byKey = new Map(r.data.map((row) => [row.key, row]));
    return {
      ok: true,
      locales,
      data: TEXT_GROUPS.map((g) => ({
        id: g.id,
        label: g.label,
        texts: g.keys.map((t) => {
          const values = textValues(byKey.get(t.key));
          return {
            key: t.key,
            label: t.label,
            long: !!t.long,
            max: textMax(t),
            values,
            code: codeTexts(t.key) as Record<string, string>,
            shown: shown(t.key),
            edited: Object.values(values).some((v) => String(v).trim() !== ""),
            stale: codeLocales(values, locales),
          };
        }),
      })),
    };
  } catch (error) {
    log({ event: "panel_texts_read_failed", error });
    return { ok: false, error: "service_unavailable" };
  }
}

/** The editor's dependencies: the `textos` lock and the writer. null: no lock. */
export async function textsEditorDeps(): Promise<TextsEditorDeps | null> {
  try {
    const [lock, repos] = await Promise.all([getLock(), getRepos()]);
    return lock ? { ...lock, writer: repos.textsWriter } : null;
  } catch (error) {
    log({ event: "panel_texts_no_deps", error });
    return null;
  }
}
