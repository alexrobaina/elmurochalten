"use client";
// Textos screen (AD-21, part 2): the site texts by block, in page order, each with its current Spanish text and an
// "editado" mark. A tap opens the sheet with the generic form (EntityForm) of a single localized field; the empty
// fields show the code text as placeholder, which is what the site shows if they stay empty. Saving writes the Textos
// tab under the `textos` lock and the site shows it in its enabled locales on the next load.
import { useRef, useState } from "react";
import { saveTextAction, type TextsActionError } from "@/app/(panel)/panel/textos/actions";
import { OPTIONAL_MARKS, placeholderMarks, type Values } from "@/features/content/schema";
import { staleLocales, takesItalics, textColumn, textErrorText, textSchema } from "@/features/texts/schema";
import type { EditorText, EditorTextGroup } from "@/lib/panel/texts";
import { LOCALES, type Locale } from "@/lib/i18n";
import { EntityForm } from "./EntityForm";
import { usePanel } from "./PanelClient";
import { Sheet } from "./Sheet";
import { andList, LOCALE_TAG } from "./locale-names";
import { ERROR_BANNER, LOCALE_NAME, LOCALE_NOT_MIGRATED } from "./texts";
import { useTranslate } from "./translate";

type Target = { key: string; group: string; backTo: string; base: Values; nonce: number };

/** What the site puts in each placeholder. */
const MARK_MEANING: Record<string, string> = {
  "{n}": "el número de temporadas",
  "{tolerancia_min}": "los minutos de tolerancia",
  "{idiomas}": "los idiomas prendidos de la web",
};

/** "inglés y francés". */
const localeNames = (locales: Locale[]) => andList(locales.map((l) => LOCALE_NAME[l]));

/** What the list shows of a text: the Spanish one in use, without the italics asterisks where the site renders them. */
function preview(t: EditorText): string {
  const code = t.code[textColumn("es")];
  const text = String(t.values[textColumn("es")] ?? "").trim() || code;
  return takesItalics(code) ? text.replace(/\*/g, "") : text;
}

function errorSummary(error: TextsActionError, fields: string[] = []): string {
  switch (error) {
    case "invalid_data": {
      const locales = LOCALES.filter((l) => fields.includes(textColumn(l)));
      return locales.length ? `Revisá el texto en ${localeNames(locales)}.` : "Revisá el texto.";
    }
    case "no_access":
      return "Tu mail no tiene acceso a los textos de la web.";
    case "busy_retry":
      return "Alguien está guardando un texto al mismo tiempo. Probá de nuevo en unos segundos.";
    case "sheet_missing":
      return LOCALE_NOT_MIGRATED;
    default:
      return ERROR_BANNER;
  }
}

/** Hint above the fields: what empty means, the placeholders to keep and the italics. */
function hintOf(t: EditorText): string {
  const code = t.code[textColumn("es")];
  const all = [...new Set(placeholderMarks(code))];
  const marks = all.filter((m) => !OPTIONAL_MARKS.has(m));
  const optional = all.filter((m) => OPTIONAL_MARKS.has(m));
  const parts = ["Si lo dejás vacío, la web muestra el texto original (el que ves en gris)."];
  if (marks.length) parts.push(`Dejá ${andList(marks)} tal cual: ahí la web pone ${andList(marks.map((m) => MARK_MEANING[m] ?? "un dato"))}.`);
  if (optional.length) parts.push(`${andList(optional)} es opcional: ahí la web pone ${andList(optional.map((m) => MARK_MEANING[m] ?? "un dato"))}.`);
  if (takesItalics(code)) parts.push("Lo que va entre asteriscos sale en cursiva: *así*.");
  return parts.join(" ");
}

/** `canTranslate`: the server has a translator (ANTHROPIC_API_KEY), so the form offers "Traducir lo que falta". */
export function TextsEditor({ groups, locales, canTranslate = false }: { groups: EditorTextGroup[]; locales: Locale[]; canTranslate?: boolean }) {
  const { execute, notify } = usePanel();
  const translate = useTranslate();
  const [target, setTarget] = useState<Target | null>(null);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [invalid, setInvalid] = useState<string[]>([]);
  const [errorTexts, setErrorTexts] = useState<Record<string, string>>({});
  const [nonce, setNonce] = useState(1);
  /** The open sheet: an answer that arrives after it closed (or after another text opened) doesn't touch it. */
  const openNonce = useRef<number | null>(null);

  const find = (key: string) => {
    for (const g of groups) {
      const t = g.texts.find((x) => x.key === key);
      if (t) return { group: g, text: t };
    }
    return null;
  };

  const open = (t: EditorText, group: EditorTextGroup) => {
    setMessage(null);
    setInvalid([]);
    setErrorTexts({});
    openNonce.current = nonce;
    setTarget({ key: t.key, group: group.label, backTo: `text-${t.key.replace(/\W/g, "-")}`, base: t.values, nonce });
    setNonce((n) => n + 1);
  };
  const close = () => {
    openNonce.current = null;
    setTarget(null);
  };

  async function save(t: Target, text: EditorText, values: Values) {
    const still = () => openNonce.current === t.nonce;
    setSending(true);
    setMessage(null);
    setInvalid([]);
    setErrorTexts({});
    const r = await execute(saveTextAction(t.key, values, t.base));
    setSending(false);
    if (!r.ok) {
      const fields = r.detail?.fields ?? [];
      if (!still()) return notify({ text: `${text.label}: ${errorSummary(r.error, fields)}` });
      setInvalid(fields);
      setErrorTexts(Object.fromEntries(fields.map((c) => [c, textErrorText(String(values[c] ?? ""), text.code[c] ?? "", text.max)])));
      setMessage(errorSummary(r.error, fields));
      return;
    }
    if (still()) close();
    const name = `${t.group} · ${text.label}`;
    if (!r.data.changed.length) return notify({ text: `${name}: no había cambios.` });
    if (LOCALES.every((l) => String(values[textColumn(l)] ?? "").trim() === "")) return notify({ text: `${name}: la web muestra el texto original.` });
    // Spanish changed and another locale wasn't touched in the same save: its text (customised or the code one) may be stale.
    const stale = staleLocales(values, t.base, locales);
    notify({
      text:
        stale.length
          ? `${name}: guardado. Cambiaste el español: revisá ${localeNames(stale)}.`
          : `${name}: guardado. La web ya lo muestra.`,
    });
  }

  const current = target ? find(target.key) : null;

  return (
    <>
      <nav className="pn-jump" aria-label="Bloques de la página">
        {groups.map((g) => (
          <a key={g.id} href={`#block-${g.id}`}>
            {g.label}
          </a>
        ))}
      </nav>

      {groups.map((g) => {
        const edited = g.texts.filter((t) => t.edited).length;
        return (
          <section key={g.id} id={`block-${g.id}`} className="pn-copy-group" aria-labelledby={`h-block-${g.id}`}>
            <div className="pn-menu-head">
              <div className="pn-menu-title">
                <h2 id={`h-block-${g.id}`}>{g.label}</h2>
                {edited ? <span className="pn-tag">{edited === 1 ? "1 editado" : `${edited} editados`}</span> : null}
              </div>
            </div>
            <ul className="pn-copy-list">
              {g.texts.map((t) => (
                <li key={t.key}>
                  <button type="button" id={`text-${t.key.replace(/\W/g, "-")}`} className="pn-copy-item" onClick={() => open(t, g)}>
                    <span className="pn-copy-label">
                      {t.label}
                      {t.edited || t.stale.length ? (
                        <span className="pn-marks">
                          {t.edited ? <span className="pn-tag">editado</span> : null}
                          {t.stale.length ? <span className="pn-tag pn-tag-alert">revisá {andList(t.stale.map((l) => LOCALE_TAG[l]))}</span> : null}
                        </span>
                      ) : null}
                    </span>
                    <span className="pn-copy-preview">{preview(t)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      {target && current ? (
        <Sheet title={current.text.label} subtitle={<p className="pn-sheet-meta">{target.group}</p>} onClose={close} backTo={target.backTo} view="form">
          <EntityForm
            key={target.nonce}
            schema={textSchema(current.text)}
            initial={target.base}
            locales={locales}
            photoUpload={false}
            placeholders={current.text.code}
            errorTexts={errorTexts}
            emptyHelp={hintOf(current.text)}
            invalid={invalid}
            message={message}
            sending={sending}
            submitLabel="Guardar"
            onSubmit={(v) => !sending && void save(target, current.text, v)}
            onPhotoError={(text) => notify({ text })}
            onTranslate={canTranslate ? translate(`text:${target.key}`) : undefined}
          >
            {current.text.edited ? (
              <div className="pn-sheet-more">
                <p className="pn-help">Borra lo que guardaste en todos los idiomas: la web vuelve a mostrar el texto original.</p>
                <button
                  type="button"
                  className="pn-link-button"
                  aria-disabled={sending || undefined}
                  onClick={() => !sending && void save(target, current.text, Object.fromEntries(LOCALES.map((l) => [textColumn(l), ""])))}
                >
                  Volver al texto original
                </button>
              </div>
            ) : null}
          </EntityForm>
        </Sheet>
      ) : null}
    </>
  );
}
