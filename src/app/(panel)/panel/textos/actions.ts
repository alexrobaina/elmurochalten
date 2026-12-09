"use server";
// Textos screen server action (AD-21, part 2). It validates its input (an editable key, lengths and the code text's
// `{placeholders}`), checks the session, the panel allowlist and `carta_emails` (the same permission as Carta), writes
// through the texts editor (under the `textos` lock) and, if it wrote, expires `sheet:texts` and refreshes: the site
// shows the change in the three locales on its next load, within seconds.
import { refresh } from "next/cache";
import type { Values } from "@/features/content/schema";
import { saveText, type TextEditError, type TextEditResult, type TextsEditorDeps } from "@/features/texts/editor";
import { textBase, validTextValues } from "@/features/texts/service";
import { expireTags } from "@/lib/panel/expire";
import { actionSession, canEditMenu } from "@/lib/panel/session";
import { textsEditorDeps } from "@/lib/panel/texts";
import { TAGS } from "@/lib/tags";

export type TextsActionError = TextEditError | "session_expired" | "no_access";
export type TextsResponse<T> = { ok: true; data: T } | { ok: false; error: TextsActionError; detail?: { fields?: string[] } };

/** Session, panel allowlist and carta_emails, in that order; then the editor's dependencies. */
async function withTexts<T>(fn: (deps: TextsEditorDeps) => Promise<TextsResponse<T>>): Promise<TextsResponse<T>> {
  const s = await actionSession();
  if (s.status === "no_session" || s.status === "no_access") return { ok: false, error: "session_expired" };
  if (s.status === "config_down") return { ok: false, error: "service_unavailable" };
  const access = await canEditMenu(s.email);
  // Config down: error band, never "no access" (AD-8).
  if (access === "config_down") return { ok: false, error: "service_unavailable" };
  if (access === "no") return { ok: false, error: "no_access" };
  const deps = await textsEditorDeps();
  if (!deps) return { ok: false, error: "service_unavailable" };
  return fn(deps);
}

/** After a write: the site (its three locales) and this screen read again (AD-10). */
function afterWrite<T extends { changed: string[] }>(r: TextEditResult<T>): TextEditResult<T> {
  if (!r.ok || !r.data.changed.length) return r;
  expireTags([TAGS.texts]);
  try {
    refresh();
  } catch {}
  return r;
}

/**
 * Saves one site text in ES/EN/FR. `base` is what the form opened with: only what the person changed is written, so a
 * change made in the spreadsheet meanwhile isn't overwritten. An empty text means "the code text".
 */
export async function saveTextAction(key: string, values: Values, base: Values): Promise<TextsResponse<{ key: string; changed: string[] }>> {
  if (typeof key !== "string") return { ok: false, error: "invalid_data" };
  const v = validTextValues(key, values);
  if (!v.ok) return v;
  // The base is only compared, never written: any three strings (a cell typed by hand may break the rules).
  const b = textBase(key, base);
  if (!b.ok) return { ok: false, error: "invalid_data" };
  return withTexts(async (deps) => afterWrite(await saveText(key, v.data, b.data, deps)));
}
