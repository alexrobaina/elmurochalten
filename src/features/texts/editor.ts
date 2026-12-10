// The site texts editor (AD-21, part 2): the only function that writes Textos. Same pattern as the menu editor
// (features/menu/editor.ts): its own lock, `lock:<env>:textos` (the same adapter and budgets as bookings, AD-3), an
// uncached read inside it, the row found by `clave` and the column by header, and only the cells that change (AD-13,
// AD-14). Values come already checked by `validTextValues`.
import { editableText } from "@/content/editable-texts";
import { changedCells, type Values } from "@/features/content/schema";
import { UPDATE_MS, hasTimeToWrite, withLock, type LockDeps } from "@/features/bookings/lock";
import { log } from "@/lib/log";
import type { TextCells, TextsWriter } from "./port";
import { textSchema, textValues } from "./service";

/** `sheet_missing`: a text in a newer language whose Textos column doesn't exist yet (needs the migration, AD-9). */
export const TEXT_EDIT_ERRORS = ["invalid_data", "busy_retry", "service_unavailable", "sheet_missing"] as const;
export type TextEditError = (typeof TEXT_EDIT_ERRORS)[number];
export type TextEditResult<T> = { ok: true; data: T } | { ok: false; error: TextEditError; detail?: { fields?: string[] } };

export type TextsEditorDeps = LockDeps & { writer: TextsWriter };

/**
 * Saves one site text in its languages. Writes only the columns the person changed (`values` against `base`, what the form
 * opened with) that differ from the sheet now: a cell changed in the sheet meanwhile and left alone in the form keeps
 * the sheet's value. A key with no row yet gets one. Emptying a text leaves its cell empty: the site shows the code text.
 * Lock busy: `busy_retry`. Sheet down or not migrated, exception or no time left: `service_unavailable`.
 */
export async function saveText(key: string, values: Values, base: Values, deps: TextsEditorDeps): Promise<TextEditResult<{ key: string; changed: string[] }>> {
  const t = editableText(key);
  if (!t) return { ok: false, error: "invalid_data" };
  const schema = textSchema(t);
  let r: { acquired: false } | { acquired: true; value: TextEditResult<{ key: string; changed: string[] }> };
  try {
    r = await withLock(
      deps,
      async (start) => {
        const read = await deps.writer.readForWrite();
        if (!read.ok) return { ok: false, error: "service_unavailable" } as const;
        const current = textValues(read.data.find((row) => row.key === key));
        const cells = changedCells(schema, current, values, base) as TextCells;
        const changed = Object.keys(cells);
        if (!changed.length) return { ok: true, data: { key, changed } } as const;
        if (!hasTimeToWrite(deps, start, UPDATE_MS)) return { ok: false, error: "service_unavailable" } as const;
        const w = await deps.writer.upsertRows([{ key, cells }]);
        return w.ok ? ({ ok: true, data: { key, changed } } as const) : ({ ok: false, error: w.error } as const);
      },
      "textos",
    );
  } catch (error) {
    log({ event: "texts_saved_failed", key, error });
    return { ok: false, error: "service_unavailable" };
  }
  if (!r.acquired) return { ok: false, error: "busy_retry" };
  if (!r.value.ok) {
    log({ event: "texts_saved_failed", key, error: r.value.error });
    return r.value;
  }
  if (r.value.data.changed.length) log({ event: "texts_saved", key, changed: r.value.data.changed });
  return r.value;
}
