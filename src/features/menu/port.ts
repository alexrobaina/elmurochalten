import type { Result } from "@/lib/result";
import type { RawMenu } from "./types";

export interface MenuRepo {
  readMenu(): Promise<Result<RawMenu, "service_unavailable">>;
}

/** Secciones (`section`) or Carta (`dish`). */
export type MenuKind = "section" | "dish";
/** Cells by column name (the adapter orders them by the real header, AD-14). */
export type MenuCells = Record<string, string | number | boolean>;

/**
 * Writes to Secciones and Carta from the panel (AD-21). Only the menu editor (editor.ts) calls it, under the
 * `carta` lock and after `readForWrite` in the same operation. Free text goes through safeCell, with RAW (AD-13).
 */
export interface MenuWriter {
  /** Uncached read of Secciones and Carta. Writes locate rows with this read. */
  readForWrite(): Promise<Result<RawMenu, "service_unavailable">>;
  /**
   * A new row with these cells; the rest stay empty. `sheet_missing`: a text for a newer locale whose column the
   * spreadsheet doesn't have yet (not migrated, AD-9); its empty cells are just skipped.
   */
  addRow(kind: MenuKind, cells: MenuCells): Promise<Result<null, "service_unavailable" | "sheet_missing">>;
  /** Only these cells of those rows, each one found by `id`, re-read just before writing (AD-14). All at once. */
  updateRows(kind: MenuKind, changes: { id: string; cells: MenuCells }[]): Promise<Result<null, "service_unavailable" | "not_found" | "sheet_missing">>;
  /** Deletes the row with that `id` (re-read first). */
  deleteRow(kind: MenuKind, id: string): Promise<Result<null, "service_unavailable" | "not_found">>;
}
