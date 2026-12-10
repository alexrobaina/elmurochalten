"use client";
// Generic form built from a content schema (AD-21, features/content/schema.ts): one tab per enabled language (AD-9, ES
// always first) for the localized fields,
// then the rest (integer, select, photo, checkboxes). Reused by the menu and the site texts. It doesn't save:
// it hands the values and the pending photo to whoever opened it.
import { useEffect, useId, useRef, useState } from "react";
import { columnOf, missingTranslations, type EntitySchema, type Field, type Values } from "@/features/content/schema";
import { DEFAULT_ENABLED, LANG_TAG, LOCALES, NATIVE_NAME, parseLocaleList, type Locale } from "@/lib/i18n";
import { appliedLocales, fillEmpty } from "./fill-empty";
import { andList, LOCALE_NAME as TAB_NAME, LOCALE_TAG as TAB } from "./locale-names";
import { shrinkPhoto } from "./shrink-photo";

export type PendingPhoto = { blob: Blob; preview: string };
/** "Traducir lo que falta": the empty columns of the enabled languages filled in (nothing saved), the ones it had to drop, or a notice. */
export type TranslateOutcome = { ok: true; data: Values; skipped: string[] } | { ok: false; message: string };
export type SelectOption = { value: string; label: string };

type Props = {
  schema: EntitySchema;
  initial: Values;
  /**
   * The site's enabled languages (Config `idiomas`, AD-9): one tab each, Spanish first. The columns of the other languages
   * keep their values (they're sent and saved unchanged) but aren't shown, translated or marked as missing.
   */
  locales?: readonly Locale[];
  /** Options of each select, by its `options` name. */
  options?: Record<string, SelectOption[]>;
  /** Preview of the current photo (480 px). */
  photoThumb?: string;
  /** false: no photo store configured; the photo field only shows the current one. */
  photoUpload: boolean;
  /** Invalid columns returned by the server. */
  invalid?: string[];
  /** Placeholder of each text column (the site texts: the code text, what shows if the field is left empty). */
  placeholders?: Record<string, string>;
  /** Error text of an invalid column, instead of the generic one ("Tiene que incluir {n}"). */
  errorTexts?: Record<string, string>;
  /** Hint above the localized fields of every tab. By default, under the other languages: empty shows the Spanish text. */
  emptyHelp?: string;
  message?: string | null;
  sending: boolean;
  submitLabel: string;
  onSubmit: (values: Values, photo: PendingPhoto | null) => void;
  /** Notice for a photo that can't be read (toast). */
  onPhotoError: (text: string) => void;
  /**
   * Translates the empty fields of the enabled languages from Spanish (AD-21, part 3). Only when the server has a translator: without it,
   * no button. The answer only fills in the form; the person reviews it and taps the submit button as always.
   */
  onTranslate?: (values: Values, locales: readonly Locale[]) => Promise<TranslateOutcome>;
  /** Notices above the submit button, from the values as they are now (they don't block saving). */
  warnings?: (values: Values) => string[];
  children?: React.ReactNode;
};

export function EntityForm({
  schema,
  initial,
  locales: enabled = DEFAULT_ENABLED,
  options = {},
  photoThumb,
  photoUpload,
  invalid = [],
  placeholders,
  errorTexts,
  emptyHelp,
  message,
  sending,
  submitLabel,
  onSubmit,
  onPhotoError,
  onTranslate,
  warnings,
  children,
}: Props) {
  const p = useId();
  const [values, setValues] = useState<Values>(initial);
  const [locale, setLocale] = useState<Locale>("es");
  const [photo, setPhoto] = useState<PendingPhoto | null>(null);
  const [local, setLocal] = useState<string[]>([]);
  const [translating, setTranslating] = useState(false);
  const [translateNote, setTranslateNote] = useState<{ text: string; alert: boolean; done?: boolean } | null>(null);
  /** The form as it is now, for the translation that arrives after an await. */
  const latest = useRef(values);
  useEffect(() => {
    latest.current = values;
  }, [values]);
  const errors = new Set([...invalid, ...local]);
  const localized = schema.fields.filter((f) => f.localized);
  const rest = schema.fields.filter((f) => !f.localized);
  const shown = LOCALES.filter((l) => l === "es" || enabled.includes(l));
  const missing = missingTranslations(schema, values, shown);
  const notices = warnings ? warnings(values) : [];

  const columnsInOrder = () => schema.fields.flatMap((f) => (f.localized ? shown.map((l) => columnOf(f, l)) : [f.name]));
  /** The first of those fields gets the focus (the sheet may be scrolled down to the Guardar button). */
  const focusFirst = (columns: string[]) =>
    requestAnimationFrame(() => {
      const first = columnsInOrder().find((c) => columns.includes(c));
      if (first) document.getElementById(`${p}-${first}`)?.focus();
    });

  // The pending photo's preview is an object URL: freed when it changes or the form closes.
  useEffect(() => () => void (photo && URL.revokeObjectURL(photo.preview)), [photo]);

  // If the server flags a field of another language, that tab opens and the first flagged field gets the focus.
  useEffect(() => {
    const l = shown.find((x) => localized.some((f) => invalid.includes(columnOf(f, x))));
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (l) setLocale(l);
    if (invalid.length) focusFirst(invalid);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invalid]);


  const set = (c: string, v: Values[string]) => setValues((x) => ({ ...x, [c]: v }));

  /** The skipped columns by field: "nombre en inglés", "texto en inglés y francés". */
  const columnNames = (columns: string[]) =>
    localized.flatMap((f) => {
      const ls = shown.filter((l) => columns.includes(columnOf(f, l)));
      return ls.length ? [`${f.label.toLowerCase()} en ${andList(ls.map((l) => TAB_NAME[l]))}`] : [];
    });

  async function translate() {
    if (!onTranslate || translating) return;
    if (!missing.length) {
      const hasSpanish = localized.some((f) => String(values[columnOf(f, "es")] ?? "").trim() !== "");
      setTranslateNote({ text: hasSpanish ? `No hay nada que traducir: ${andList(shown.filter((l) => l !== "es").map((l) => TAB_NAME[l]))} ya ${shown.length > 2 ? "están escritos" : "está escrito"}.` : "No hay nada que traducir: escribí primero el español.", alert: false });
      return;
    }
    setTranslating(true);
    setTranslateNote(null);
    const sent = values;
    const r = await onTranslate(sent, shown);
    setTranslating(false);
    if (!r.ok) return setTranslateNote({ text: r.message, alert: true });
    // Only fields still empty, and only if their Spanish didn't change while waiting.
    const fill = fillEmpty(sent, latest.current, r.data, schema);
    setValues((x) => fillEmpty(sent, x, r.data, schema).values);
    const locales = appliedLocales(schema, fill.applied);
    if (locales.length) setLocale(locales[0]);
    const skipped = r.skipped.length ? `No pudimos traducir ${andList(columnNames(r.skipped))}; escribilo a mano.` : "";
    if (locales.length) {
      setTranslateNote({ text: `Traducido: revisá ${andList(locales.map((l) => TAB_NAME[l]))} y guardá.${skipped ? ` ${skipped}` : ""}`, alert: r.skipped.length > 0, done: true });
    } else if (skipped) {
      setTranslateNote({ text: skipped, alert: true });
    } else if (fill.staleSpanish) {
      setTranslateNote({ text: "Cambiaste el español mientras traducíamos: tocá de nuevo Traducir lo que falta.", alert: false });
    } else {
      setTranslateNote({ text: "No quedó nada por completar: ya escribiste esos campos.", alert: false });
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    // Only what the browser can tell for sure; the server validates everything again.
    const empty = schema.fields
      .filter((f) => f.required && f.type !== "checkbox")
      .map((f) => columnOf(f, "es"))
      .filter((c) => String(values[c] ?? "").trim() === "");
    setLocal(empty);
    if (empty.length) {
      if (localized.some((f) => empty.includes(columnOf(f, "es")))) setLocale("es");
      focusFirst(empty);
      return;
    }
    onSubmit(values, photo);
  }

  const field = (f: Field, l?: Locale) => {
    const c = columnOf(f, l);
    const id = `${p}-${c}`;
    const bad = errors.has(c);
    const a11y = { id, "aria-invalid": bad ? (true as const) : undefined, "aria-describedby": bad || f.help ? `${id}-help` : undefined };
    const help = bad ? (
      <p className="pn-field-error" id={`${id}-help`}>
        {errorTexts?.[c] ?? errorOf(f, l)}
      </p>
    ) : f.help && (!l || l === "es") ? (
      <p className="pn-help" id={`${id}-help`}>
        {f.help}
      </p>
    ) : null;
    // An empty site text shows the code one (the placeholder): this copies it into the field to edit it from there.
    const fill =
      placeholders?.[c] && String(values[c] ?? "") === "" ? (
        <button
          type="button"
          className="pn-link-button pn-fill"
          onClick={() => {
            set(c, placeholders[c]);
            requestAnimationFrame(() => document.getElementById(id)?.focus());
          }}
        >
          Partir del texto original
        </button>
      ) : null;
    const label = (
      <label htmlFor={id}>
        {f.label}
        {l && l !== "es" ? <span className="pn-optional"> en {TAB_NAME[l]}</span> : null}
        {/* Site texts (placeholders): empty is the norm, it means "the original text", so no "(opcional)". */}
        {!f.required && !placeholders && f.type !== "checkbox" && f.type !== "photo" && (!l || l === "es") ? <span className="pn-optional"> (opcional)</span> : null}
      </label>
    );
    switch (f.type) {
      case "text":
        return (
          <div className="pn-field" key={c}>
            {label}
            <input
              {...a11y}
              value={String(values[c] ?? "")}
              maxLength={f.max}
              onChange={(e) => set(c, e.target.value)}
              placeholder={placeholders ? placeholders[c] : l && l !== "es" ? String(values[columnOf(f, "es")] ?? "") : undefined}
            />
            {help}
            {fill}
          </div>
        );
      case "longtext":
        return (
          <div className="pn-field" key={c}>
            {label}
            <textarea {...a11y} rows={3} value={String(values[c] ?? "")} maxLength={f.max} onChange={(e) => set(c, e.target.value)} placeholder={placeholders?.[c]} />
            {help}
            {fill}
          </div>
        );
      case "integer":
        return (
          <div className="pn-field pn-field-short" key={c}>
            {label}
            <input {...a11y} inputMode="numeric" autoComplete="off" value={String(values[c] ?? "")} onChange={(e) => set(c, e.target.value.replace(/[^\d.]/g, ""))} />
            {help}
          </div>
        );
      case "time":
        return (
          <div className="pn-field pn-field-short" key={c}>
            {label}
            <input {...a11y} type="time" step={60} value={String(values[c] ?? "")} onChange={(e) => set(c, e.target.value)} />
            {help}
          </div>
        );
      case "email":
      case "phone":
        return (
          <div className="pn-field" key={c}>
            {label}
            <input
              {...a11y}
              type={f.type === "email" ? "email" : "tel"}
              inputMode={f.type === "email" ? "email" : "tel"}
              autoComplete="off"
              value={String(values[c] ?? "")}
              maxLength={f.max}
              onChange={(e) => set(c, e.target.value)}
            />
            {help}
          </div>
        );
      case "select": {
        const list = (f.options ? options[f.options] : []) ?? [];
        const value = String(values[c] ?? "");
        // An optional select with an empty choice ("Ninguno") takes "" as one more option.
        const known = (f.empty !== undefined && !f.required && value === "") || list.some((o) => o.value === value);
        return (
          <div className="pn-field" key={c}>
            {label}
            <select {...a11y} value={value} onChange={(e) => set(c, e.target.value)}>
              {/* A value that isn't among the options (a dish whose section is gone): nothing shows as chosen. */}
              {!known ? (
                <option value={value} disabled>
                  {f.placeholder ?? "Elegí una opción"}
                </option>
              ) : null}
              {f.empty !== undefined && !f.required ? <option value="">{f.empty}</option> : null}
              {list.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            {help}
          </div>
        );
      }
      case "checkbox":
        return f.help ? (
          <div className="pn-check-field" key={c}>
            <label className="pn-check">
              <input type="checkbox" id={id} checked={values[c] === true} aria-describedby={`${id}-help`} onChange={(e) => set(c, e.target.checked)} />
              <span>{f.label}</span>
            </label>
            <p className="pn-help" id={`${id}-help`}>
              {f.help}
            </p>
          </div>
        ) : (
          <label className="pn-check" key={c}>
            <input type="checkbox" id={id} checked={values[c] === true} onChange={(e) => set(c, e.target.checked)} />
            <span>{f.label}</span>
          </label>
        );
      case "locales": {
        // One checkbox per built-in language, in its own words; Spanish is always on.
        const on = parseLocaleList(String(values[c] ?? "")).locales;
        const was = parseLocaleList(String(initial[c] ?? "")).locales;
        const turnedOn = on.some((l) => !was.includes(l));
        const toggle = (l: Locale, checked: boolean) => set(c, LOCALES.filter((x) => x === "es" || (x === l ? checked : on.includes(x))).join(","));
        return (
          <fieldset className="pn-field pn-locale-field" key={c} aria-describedby={f.help ? `${id}-help` : undefined}>
            <legend className="sr-only">{f.label}</legend>
            <div className="pn-locale-list">
              {LOCALES.map((l) => (
                <label className="pn-check" key={l}>
                  <input type="checkbox" id={l === "es" ? id : undefined} checked={on.includes(l)} disabled={l === "es"} onChange={(e) => toggle(l, e.target.checked)} />
                  <span>
                    <span lang={LANG_TAG[l]}>{NATIVE_NAME[l]}</span>
                    {l === "es" ? <span className="pn-optional"> (siempre)</span> : null}
                  </span>
                </label>
              ))}
            </div>
            {f.help ? (
              <p className="pn-help" id={`${id}-help`}>
                {f.help}
              </p>
            ) : null}
            {turnedOn ? (
              <p className="pn-warnings" role="status">
                Antes de prenderlo, revisá que la carta y los textos estén traducidos (Traducir lo que falta).
              </p>
            ) : null}
          </fieldset>
        );
      }
      case "photo":
        return (
          <PhotoField
            key={c}
            id={id}
            label={f.label}
            current={values[c] ? photoThumb : undefined}
            pending={photo}
            upload={photoUpload}
            onPick={async (file) => {
              try {
                const blob = await shrinkPhoto(file);
                setPhoto({ blob, preview: URL.createObjectURL(blob) });
              } catch {
                onPhotoError("No pudimos leer esa foto. Probá con otra (JPG o PNG).");
              }
            }}
            onRemove={() => {
              if (photo) setPhoto(null);
              else set(c, "");
            }}
          />
        );
    }
  };

  const tabs = localized.length > 0 && shown.length > 1;
  return (
    <form className="pn-form" noValidate onSubmit={submit}>
      {tabs && onTranslate ? (
        <div className="pn-translate">
          <button
            type="button"
            className="pn-link-button"
            aria-disabled={translating || !missing.length || undefined}
            aria-describedby={translateNote ? `${p}-translate` : undefined}
            onClick={() => void translate()}
          >
            {translating ? "Traduciendo…" : "Traducir lo que falta"}
          </button>
          <p className={`pn-help${translateNote ? (translateNote.alert ? " pn-translate-alert" : translateNote.done ? " pn-translate-done" : "") : ""}`} id={`${p}-translate`} role="status">
            {translateNote?.text ?? (translating ? "Traduciendo del español. Tarda unos segundos." : "")}
          </p>
        </div>
      ) : null}
      {tabs ? (
        <div className={`pn-tabs${shown.length > 4 ? " pn-tabs-many" : ""}`} role="group" aria-label="Idioma">
          {shown.map((l) => (
            <button key={l} type="button" aria-pressed={locale === l} className={missing.includes(l) ? "pn-tab-missing" : undefined} onClick={() => setLocale(l)}>
              {TAB[l]}
              {missing.includes(l) ? <span className="sr-only"> (falta traducir)</span> : null}
            </button>
          ))}
        </div>
      ) : null}
      {tabs ? (
        <div className="pn-tab-panel">
          {emptyHelp ? <p className="pn-help">{emptyHelp}</p> : locale !== "es" ? <p className="pn-help">Si lo dejás vacío, la web muestra el texto en español.</p> : null}
          {localized.map((f) => field(f, locale))}
        </div>
      ) : (
        // Only Spanish on: the localized fields without tabs.
        <>
          {emptyHelp && localized.length ? <p className="pn-help">{emptyHelp}</p> : null}
          {localized.map((f) => field(f, "es"))}
        </>
      )}
      {rest.map((f) => field(f))}
      {notices.length ? (
        <ul className="pn-warnings" aria-live="polite">
          {notices.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      ) : null}
      {message ? (
        <p className="pn-message" role="alert">
          {message}
        </p>
      ) : null}
      <div className="pn-button-row">
        <button type="submit" className="pn-button pn-button-main" aria-disabled={sending || undefined}>
          {sending ? "Guardando…" : submitLabel}
        </button>
      </div>
      {children}
    </form>
  );
}

function errorOf(f: Field, l?: Locale): string {
  if (f.type === "integer") return f.min !== undefined ? `Un número entero, de ${f.min} a ${f.max ?? "más"}.` : "Un número entero en pesos, sin $ ni centavos.";
  if (f.type === "time") return "Una hora como 20:30.";
  if (f.type === "email") return "Un mail como nombre@dominio.com.";
  if (f.type === "phone") return "Un teléfono con característica, como 2962 12-3456.";
  if (f.type === "photo") return "Esa foto no sirve: elegí otra.";
  if (f.type === "select") return "Elegí una opción.";
  if (f.required && (!l || l === "es")) return "Completá este dato.";
  return `Revisá este dato${f.max ? ` (hasta ${f.max} letras)` : ""}.`;
}

/** Photo: preview (current or pending), take one, choose one, remove. Uploaded on save. */
function PhotoField({
  id,
  label,
  current,
  pending,
  upload,
  onPick,
  onRemove,
}: {
  id: string;
  label: string;
  current?: string;
  pending: PendingPhoto | null;
  upload: boolean;
  onPick: (f: File) => void;
  onRemove: () => void;
}) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const shown = pending?.preview ?? current;
  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f) onPick(f);
  };
  return (
    <fieldset className="pn-field pn-photo-field" aria-describedby={`${id}-help`}>
      <legend>{label}</legend>
      <div className="pn-photo-box">
        {shown ? (
          // eslint-disable-next-line @next/next/no-img-element -- panel preview (object URL or stored variant)
          <img src={shown} alt={pending ? "Foto nueva, sin guardar" : "Foto actual"} />
        ) : (
          <span>Sin foto</span>
        )}
      </div>
      <p className="pn-help" id={`${id}-help`}>
        {!upload ? "Para subir fotos falta configurar dónde se guardan. Escribile a Lenga." : pending ? "La foto se sube al guardar." : "Horizontal y con buena luz. Se achica sola antes de subir."}
      </p>
      <div className="pn-button-row">
        {upload ? (
          <>
            <button type="button" className="pn-button pn-button-light pn-button-small" onClick={() => camera.current?.click()}>
              Sacar foto
            </button>
            <button type="button" className="pn-button pn-button-light pn-button-small" onClick={() => gallery.current?.click()}>
              Elegir foto
            </button>
            <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={pick} />
            <input ref={gallery} type="file" accept="image/jpeg,image/png,image/webp,image/*" hidden onChange={pick} />
          </>
        ) : null}
        {shown ? (
          <button type="button" className="pn-link-button" onClick={onRemove}>
            {pending ? "Descartar la nueva" : "Quitar foto"}
          </button>
        ) : null}
      </div>
    </fieldset>
  );
}
