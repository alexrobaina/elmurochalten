// Site texts edited from the panel (AD-21, part 2): the Textos tab, `clave | texto_es | texto_en | texto_fr | texto_de…`
// (one column per locale, AD-9). It overrides
// src/content/dictionaries.ts per locale; an empty cell means "the code text".
import type { Locale } from "@/lib/i18n";
import type { Result } from "@/lib/result";

/** A Textos row as read: the key as written in the sheet (not yet checked) and its texts ("" = the code text). */
export type TextRow = { key: string } & Record<Locale, string>;

/**
 * `sheet_missing`: the spreadsheet has no Textos tab (or it lacks one of its first columns, `clave`…`texto_fr`) yet, it needs
 * `npm run sheet-template -- --migrate`. The site then shows the code texts; the panel says so and doesn't save.
 */
export type TextsReadError = "service_unavailable" | "sheet_missing";

/** Display read (cached, AD-10). Never throws: on any failure the site falls back to the code texts. */
export interface TextsRepo {
  readTexts(): Promise<Result<TextRow[], TextsReadError>>;
}

/** Cells by column name (`texto_es`…); the adapter puts them under the real header (AD-14). */
export type TextCells = Record<string, string>;

/**
 * Writes to Textos from the panel. Only the texts editor (editor.ts) calls it, under the `textos` lock and after
 * `readForWrite` in the same operation. Free text goes through safeCell, with RAW (AD-13).
 */
export interface TextsWriter {
  /** Uncached read of Textos. Writes locate rows with this read. */
  readForWrite(): Promise<Result<TextRow[], TextsReadError>>;
  /**
   * Only these cells, each row found by `clave` and re-read just before writing (AD-14); a key with no row gets a new
   * one (`clave` + these cells). All at once. `sheet_missing`: a text for a newer locale whose column the tab doesn't
   * have yet (not migrated, AD-9); its empty cells are just skipped.
   */
  upsertRows(changes: { key: string; cells: TextCells }[]): Promise<Result<null, "service_unavailable" | "sheet_missing">>;
}
